package app.concertvault.tv.data

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

private val settingsJson = Json { ignoreUnknownKeys = true }

/** The result of a connection check or a sync (spec 003 N8). */
enum class NasCheck { Ok, Unreachable, WrongLogin, NoFolder, NoCatalog, BadFormat, Failed }

/** How multichannel audio reaches the speakers (research T5). */
enum class AudioMode { Auto, DecodeOnTv }

/** A file server the TV reads over SMB (spec 003): the NAS, or a computer sharing a folder. */
@Serializable
data class SmbServer(val id: String, val name: String, val host: String, val user: String, val password: String)

/**
 * The home file shares (spec 003, data-model.md Connection settings): servers, the share holding the
 * catalog ([syncShare]), which server serves each share ([shareHosts], share → server id, from the
 * last probe), and the last sync ([checkedAt] time in ms, or [error]).
 */
data class FileShares(
    val servers: List<SmbServer> = emptyList(),
    val syncShare: String = "",
    val shareHosts: Map<String, String> = emptyMap(),
    val checkedAt: Long? = null,
    val error: NasCheck? = null,
) {
    val configured get() = servers.isNotEmpty() && syncShare.isNotBlank()
    fun server(id: String?) = servers.firstOrNull { it.id == id }
    fun serverByHost(host: String) = servers.firstOrNull { it.host.equals(host, ignoreCase = true) }
}

/** What the app remembers between launches: the Mac pairing, audio mode, the file shares. */
data class TvSettings(val address: String, val token: String, val audioMode: AudioMode, val shares: FileShares = FileShares(), val smbTest: List<String> = emptyList()) {
    val isConnected get() = address.isNotBlank() && token.isNotBlank()
}

private val Context.store by preferencesDataStore(name = "settings")

private val ADDRESS = stringPreferencesKey("address")
private val TOKEN = stringPreferencesKey("token")
private val AUDIO_MODE = stringPreferencesKey("audio_mode")
// File-share logins stay in this app-private store on the TV only (constitution: home file shares).
private val SERVERS = stringPreferencesKey("smb_servers")
private val SYNC_SHARE = stringPreferencesKey("sync_share")
private val SHARE_HOSTS = stringPreferencesKey("share_hosts")
// Before servers (one WebDAV NAS): read once to carry the login over.
private val NAS_ADDRESS = stringPreferencesKey("nas_address")
private val NAS_USER = stringPreferencesKey("nas_user")
private val NAS_PASSWORD = stringPreferencesKey("nas_password")
private val NAS_FOLDER = stringPreferencesKey("nas_folder")
private val NAS_CHECKED_AT = longPreferencesKey("nas_checked_at")
private val NAS_ERROR = stringPreferencesKey("nas_error")
// The SMB playback test's last server and login (owner-typed, this TV only).
private val SMB_TEST = stringPreferencesKey("smb_test")

class SettingsRepository(private val context: Context) {
    val settings: Flow<TvSettings> = context.store.data.map { p -> settingsOf(p) }

    private fun settingsOf(p: Preferences): TvSettings =
        TvSettings(
            address = p[ADDRESS] ?: "",
            token = p[TOKEN] ?: "",
            audioMode = runCatching { AudioMode.valueOf(p[AUDIO_MODE] ?: "") }.getOrDefault(AudioMode.Auto),
            shares = FileShares(
                servers = p[SERVERS]?.let { runCatching { settingsJson.decodeFromString<List<SmbServer>>(it) }.getOrNull() }
                    // The NAS saved before servers existed becomes the first server.
                    ?: p[NAS_ADDRESS]?.takeIf { it.isNotBlank() }?.let { a -> listOf(SmbServer("nas", "NAS", a.substringBefore(':'), p[NAS_USER] ?: "", p[NAS_PASSWORD] ?: "")) }
                    ?: emptyList(),
                syncShare = p[SYNC_SHARE] ?: p[NAS_FOLDER] ?: "",
                shareHosts = p[SHARE_HOSTS]?.let { runCatching { settingsJson.decodeFromString<Map<String, String>>(it) }.getOrNull() } ?: emptyMap(),
                checkedAt = p[NAS_CHECKED_AT],
                error = p[NAS_ERROR]?.let { e -> runCatching { NasCheck.valueOf(e) }.getOrNull() },
            ),
            smbTest = p[SMB_TEST]?.split('\u0000') ?: emptyList(),
        )

    suspend fun saveConnection(address: String, token: String) {
        context.store.edit {
            it[ADDRESS] = address
            it[TOKEN] = token
        }
    }

    suspend fun forgetToken() {
        context.store.edit { it.remove(TOKEN) }
    }

    private suspend fun editShares(change: (FileShares) -> FileShares) {
        context.store.edit { p ->
            val now = settingsOf(p).shares
            val next = change(now)
            p[SERVERS] = settingsJson.encodeToString(next.servers)
            p[SYNC_SHARE] = next.syncShare
            p[SHARE_HOSTS] = settingsJson.encodeToString(next.shareHosts)
            listOf(NAS_ADDRESS, NAS_USER, NAS_PASSWORD, NAS_FOLDER).forEach { p.remove(it) }
        }
    }

    /** Adds or replaces a server; its share mapping is probed again at the next sync. */
    suspend fun saveServer(server: SmbServer) = editShares { s ->
        s.copy(servers = s.servers.filter { it.id != server.id } + server, shareHosts = s.shareHosts.filterValues { it != server.id })
    }

    suspend fun removeServer(id: String) = editShares { s ->
        s.copy(servers = s.servers.filter { it.id != id }, shareHosts = s.shareHosts.filterValues { it != id })
    }

    suspend fun setSyncShare(share: String) = editShares { it.copy(syncShare = share.trim().trim('/')) }

    suspend fun setShareHosts(map: Map<String, String>) = editShares { it.copy(shareHosts = map) }

    /** Records the result of a connection check: [result] Ok stores the time, anything else the error. */
    suspend fun setNasCheck(result: NasCheck, at: Long = System.currentTimeMillis()) {
        context.store.edit {
            it[NAS_CHECKED_AT] = at
            if (result == NasCheck.Ok) it.remove(NAS_ERROR) else it[NAS_ERROR] = result.name
        }
    }

    /** Remembers the SMB test's server, user, password and path. */
    suspend fun saveSmbTest(host: String, user: String, password: String, path: String) {
        context.store.edit { it[SMB_TEST] = listOf(host, user, password, path).joinToString("\u0000") }
    }

    suspend fun setAudioMode(mode: AudioMode) {
        context.store.edit { it[AUDIO_MODE] = mode.name }
    }
}
