package app.concertvault.tv.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** The result of checking the NAS connection (spec 003 N8). */
enum class NasCheck { Ok, Unreachable, WrongLogin, NoFolder, NoCatalog, BadFormat, Failed }

/** How multichannel audio reaches the speakers (research T5). */
enum class AudioMode { Auto, DecodeOnTv }

/**
 * The NAS connection (spec 003): WebDAV address with port, the TV's NAS user and password, and the
 * sync folder's share. [checkedAt]/[error] are the last connection check (time in ms, or the error).
 */
data class NasConnection(
    val address: String,
    val user: String,
    val password: String,
    val syncFolder: String,
    val checkedAt: Long? = null,
    val error: NasCheck? = null,
)

/** What the app remembers between launches: the Mac's address, the access token, audio mode, the NAS. */
data class TvSettings(val address: String, val token: String, val audioMode: AudioMode, val nas: NasConnection? = null, val smbTest: List<String> = emptyList()) {
    val isConnected get() = address.isNotBlank() && token.isNotBlank()
}

private val Context.store by preferencesDataStore(name = "settings")

private val ADDRESS = stringPreferencesKey("address")
private val TOKEN = stringPreferencesKey("token")
private val AUDIO_MODE = stringPreferencesKey("audio_mode")
// The NAS login stays in this app-private store on the TV only (constitution: home-NAS exception).
private val NAS_ADDRESS = stringPreferencesKey("nas_address")
private val NAS_USER = stringPreferencesKey("nas_user")
private val NAS_PASSWORD = stringPreferencesKey("nas_password")
private val NAS_FOLDER = stringPreferencesKey("nas_folder")
private val NAS_CHECKED_AT = longPreferencesKey("nas_checked_at")
private val NAS_ERROR = stringPreferencesKey("nas_error")
// The SMB playback test's last server and login (owner-typed, this TV only).
private val SMB_TEST = stringPreferencesKey("smb_test")

class SettingsRepository(private val context: Context) {
    val settings: Flow<TvSettings> = context.store.data.map { p ->
        TvSettings(
            address = p[ADDRESS] ?: "",
            token = p[TOKEN] ?: "",
            audioMode = runCatching { AudioMode.valueOf(p[AUDIO_MODE] ?: "") }.getOrDefault(AudioMode.Auto),
            nas = p[NAS_ADDRESS]?.takeIf { it.isNotBlank() }?.let { address ->
                NasConnection(
                    address = address,
                    user = p[NAS_USER] ?: "",
                    password = p[NAS_PASSWORD] ?: "",
                    syncFolder = p[NAS_FOLDER] ?: "",
                    checkedAt = p[NAS_CHECKED_AT],
                    error = p[NAS_ERROR]?.let { e -> runCatching { NasCheck.valueOf(e) }.getOrNull() },
                )
            },
            smbTest = p[SMB_TEST]?.split('\u0000') ?: emptyList(),
        )
    }

    suspend fun saveConnection(address: String, token: String) {
        context.store.edit {
            it[ADDRESS] = address
            it[TOKEN] = token
        }
    }

    suspend fun forgetToken() {
        context.store.edit { it.remove(TOKEN) }
    }

    suspend fun saveNas(nas: NasConnection) {
        context.store.edit {
            it[NAS_ADDRESS] = nas.address
            it[NAS_USER] = nas.user
            it[NAS_PASSWORD] = nas.password
            it[NAS_FOLDER] = nas.syncFolder
            it.remove(NAS_CHECKED_AT)
            it.remove(NAS_ERROR)
        }
    }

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

    suspend fun forgetNas() {
        context.store.edit { p -> listOf(NAS_ADDRESS, NAS_USER, NAS_PASSWORD, NAS_FOLDER, NAS_CHECKED_AT, NAS_ERROR).forEach { p.remove(it) } }
    }

    suspend fun setAudioMode(mode: AudioMode) {
        context.store.edit { it[AUDIO_MODE] = mode.name }
    }
}
