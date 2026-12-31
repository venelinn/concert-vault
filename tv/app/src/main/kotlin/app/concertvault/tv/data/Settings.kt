package app.concertvault.tv.data

import app.concertvault.tv.player.AudioChoice
import app.concertvault.tv.player.AudioTrackPref
import app.concertvault.tv.player.SubtitleLook
import app.concertvault.tv.player.SubtitlePosition
import app.concertvault.tv.player.SubtitleSettings
import app.concertvault.tv.player.SubtitleSize

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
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

/** How the concert page shows its setlist: text cards, one-line pills, or the whole show as a bar. */
enum class SetlistStyle { Cards, Pills, Timeline }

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
data class TvSettings(
    val address: String,
    val token: String,
    val audioMode: AudioMode,
    val shares: FileShares = FileShares(),
    val smbTest: List<String> = emptyList(),
    /** Which audio track plays when a file has several. */
    val audioTrack: AudioTrackPref = AudioTrackPref.Best,
    /** Audio tracks chosen in the player, per concert ([AudioChoice.signature]). */
    val audioChoices: Map<String, String> = emptyMap(),
    /** Settings → Playback → Subtitles (spec 014). */
    val subtitles: SubtitleSettings = SubtitleSettings(),
    /** Subtitles chosen in the player, per concert: a track's signature or [SubtitleChoice.OFF]. */
    val subtitleChoices: Map<String, String> = emptyMap(),
    /** Picture shapes chosen in the player, per concert ([app.concertvault.tv.player.PictureShape] names). */
    val pictureShapes: Map<String, String> = emptyMap(),
    /** Minutes without a key press before the screensaver starts (spec 008); 0 = never. */
    val screensaverMinutes: Int = DEFAULT_SCREENSAVER_MINUTES,
    /** The screensaver suggests only concerts with surround sound (5.1, 7.1, Atmos / DTS:X). */
    val screensaverBetterSound: Boolean = false,
    /** The screensaver shows the time (bottom right). */
    val screensaverClock: Boolean = true,
    /** A soft dark shade along the bottom of the screensaver so its text stays readable. */
    val screensaverShade: Boolean = true,
    /** The screensaver also uses backgrounds that aren't sharp or full-screen (band photos, smaller pictures). */
    val screensaverAnyBackdrop: Boolean = false,
    /** A short sound with the opening animation when the app starts. */
    val startupSound: Boolean = true,
    /** When a concert ends, the next one starts after a 15 s countdown (Play next). */
    val playNext: Boolean = true,
    /** Seconds the song name shows when a new song starts in the player; 0 = off. */
    val songNameSeconds: Int = DEFAULT_SONG_NAME_SECONDS,
    /** How the concert page shows its setlist. */
    val setlistStyle: SetlistStyle = SetlistStyle.Cards,
    /** The band's members (photos, names) below the setlist on a concert's page (spec 017). */
    val showMembers: Boolean = true,
    /** Collections (spec 012) under Playlists; off hides them all on this TV. */
    val showCollections: Boolean = true,
    /** What was searched for on this TV, newest first (shown as pills on an empty search). */
    val recentSearches: List<String> = emptyList(),
    /** The TV's own library (spec 005): folders it scans, online lookups, last scan. */
    val library: LibrarySettings = LibrarySettings(),
) {
    val isConnected get() = address.isNotBlank() && token.isNotBlank()
}

/** A folder on a share that the TV scans for concerts (spec 005 data-model.md `library_folder`). */
@Serializable
data class LibraryFolderRef(
    val id: String,
    val share: String,
    val path: String,
    val addedAt: String,
    /** What the folder holds: [KIND_CONCERTS], [KIND_DOCUMENTARIES] or [KIND_HOME] (asked when it's added). */
    val kind: String = KIND_CONCERTS,
    /** Home videos or documentaries that also show in Home rows and the Concerts tab (owner's switch). */
    val showEverywhere: Boolean = false,
) {
    companion object {
        const val KIND_CONCERTS = "concerts"
        const val KIND_DOCUMENTARIES = "documentaries"
        /** Home videos (spec 018): each video its own item, kept out of Concerts and Home rows. */
        const val KIND_HOME = "home"
    }
}

/**
 * Spec 005 data-model.md Settings. The Concertio folder is [FileShares.syncShare] (one setting, research
 * S3). Lookup keys live only here: never in tv-settings.json, the Concertio folder or a backup.
 */
data class LibrarySettings(
    val folders: List<LibraryFolderRef> = emptyList(),
    val lookupsOn: Boolean = false,
    val tmdbKey: String = "",
    val fanartKey: String = "",
    /** ISO time of the last finished scan; an automatic scan runs when it's older than 4 hours. */
    val lastScanAt: String? = null,
    /** The library's My list, progress and playlists were carried over to a Manager catalog (FR-019a), once. */
    val carriedOver: Boolean = false,
) {
    val configured get() = folders.isNotEmpty()
}

const val DEFAULT_SCREENSAVER_MINUTES = 5
/** The screensaver delays offered in Settings (0 = off). */
val SCREENSAVER_CHOICES = listOf(1, 5, 10, 0)

const val DEFAULT_SONG_NAME_SECONDS = 8
/** The song-name times offered in Settings (0 = off); any other value is "Custom". */
val SONG_NAME_CHOICES = listOf(0, 4, 8, 15)
/** The range of a custom song-name time. */
val SONG_NAME_RANGE = 1..60

private val Context.store by preferencesDataStore(name = "settings")

private val ADDRESS = stringPreferencesKey("address")
private val TOKEN = stringPreferencesKey("token")
private val AUDIO_MODE = stringPreferencesKey("audio_mode")
private val AUDIO_TRACK = stringPreferencesKey("audio_track")
private val AUDIO_CHOICES = stringPreferencesKey("audio_choices")
private val SUBTITLES_DEFAULT_ON = booleanPreferencesKey("subtitles_default_on")
private val SUBTITLES_LANGUAGE = stringPreferencesKey("subtitles_language")
private val SUBTITLES_LOOK = stringPreferencesKey("subtitles_look")
private val SUBTITLES_SIZE = stringPreferencesKey("subtitles_size")
private val SUBTITLES_POSITION = stringPreferencesKey("subtitles_position")
private val SUBTITLES_BOLD = booleanPreferencesKey("subtitles_bold")
private val SUBTITLE_CHOICES = stringPreferencesKey("subtitle_choices")
private val PICTURE_SHAPES = stringPreferencesKey("picture_shapes")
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
private val SCREENSAVER_MINUTES = intPreferencesKey("screensaver_minutes")
private val SCREENSAVER_SOUND = booleanPreferencesKey("screensaver_better_sound")
private val SCREENSAVER_CLOCK = booleanPreferencesKey("screensaver_clock")
private val SCREENSAVER_SHADE = booleanPreferencesKey("screensaver_shade")
private val SCREENSAVER_ANY_BACKDROP = booleanPreferencesKey("screensaver_any_backdrop")
private val SHOW_COLLECTIONS = booleanPreferencesKey("show_collections")
private val RECENT_SEARCHES = stringPreferencesKey("recent_searches")
const val RECENT_SEARCHES_MAX = 8
private val STARTUP_SOUND = booleanPreferencesKey("startup_sound")
private val PLAY_NEXT = booleanPreferencesKey("play_next")
private val SHOW_MEMBERS = booleanPreferencesKey("show_members")
private val LIBRARY_FOLDERS = stringPreferencesKey("library_folders")
private val LOOKUPS_ON = booleanPreferencesKey("lookups_on")
private val TMDB_KEY = stringPreferencesKey("tmdb_key")
private val FANART_KEY = stringPreferencesKey("fanart_key")
private val LAST_SCAN_AT = stringPreferencesKey("last_scan_at")
private val LIBRARY_CARRIED_OVER = booleanPreferencesKey("library_carried_over")
private val SONG_NAME_SECONDS = intPreferencesKey("song_name_seconds")
private val SETLIST_STYLE = stringPreferencesKey("setlist_style")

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
            audioTrack = runCatching { AudioTrackPref.valueOf(p[AUDIO_TRACK] ?: "") }.getOrDefault(AudioTrackPref.Best),
            audioChoices = p[AUDIO_CHOICES]?.let { runCatching { settingsJson.decodeFromString<Map<String, String>>(it) }.getOrNull() } ?: emptyMap(),
            subtitles = subtitlesOf(p),
            subtitleChoices = p[SUBTITLE_CHOICES]?.let { runCatching { settingsJson.decodeFromString<Map<String, String>>(it) }.getOrNull() } ?: emptyMap(),
            pictureShapes = p[PICTURE_SHAPES]?.let { runCatching { settingsJson.decodeFromString<Map<String, String>>(it) }.getOrNull() } ?: emptyMap(),
            screensaverMinutes = p[SCREENSAVER_MINUTES] ?: DEFAULT_SCREENSAVER_MINUTES,
            screensaverBetterSound = p[SCREENSAVER_SOUND] ?: false,
            screensaverClock = p[SCREENSAVER_CLOCK] ?: true,
            screensaverShade = p[SCREENSAVER_SHADE] ?: true,
            screensaverAnyBackdrop = p[SCREENSAVER_ANY_BACKDROP] ?: false,
            showCollections = p[SHOW_COLLECTIONS] ?: true,
            recentSearches = p[RECENT_SEARCHES]?.let { runCatching { settingsJson.decodeFromString<List<String>>(it) }.getOrNull() } ?: emptyList(),
            startupSound = p[STARTUP_SOUND] ?: true,
            playNext = p[PLAY_NEXT] ?: true,
            songNameSeconds = p[SONG_NAME_SECONDS] ?: DEFAULT_SONG_NAME_SECONDS,
            setlistStyle = runCatching { SetlistStyle.valueOf(p[SETLIST_STYLE] ?: "") }.getOrDefault(SetlistStyle.Cards),
            showMembers = p[SHOW_MEMBERS] ?: true,
            library = LibrarySettings(
                folders = p[LIBRARY_FOLDERS]?.let { runCatching { settingsJson.decodeFromString<List<LibraryFolderRef>>(it) }.getOrNull() } ?: emptyList(),
                lookupsOn = p[LOOKUPS_ON] ?: false,
                tmdbKey = p[TMDB_KEY] ?: "",
                fanartKey = p[FANART_KEY] ?: "",
                lastScanAt = p[LAST_SCAN_AT],
                carriedOver = p[LIBRARY_CARRIED_OVER] ?: false,
            ),
        )

    private fun subtitlesOf(p: Preferences): SubtitleSettings {
        val d = SubtitleSettings()
        return SubtitleSettings(
            defaultOn = p[SUBTITLES_DEFAULT_ON] ?: d.defaultOn,
            language = p[SUBTITLES_LANGUAGE] ?: d.language,
            look = runCatching { SubtitleLook.valueOf(p[SUBTITLES_LOOK] ?: "") }.getOrDefault(d.look),
            size = runCatching { SubtitleSize.valueOf(p[SUBTITLES_SIZE] ?: "") }.getOrDefault(d.size),
            position = runCatching { SubtitlePosition.valueOf(p[SUBTITLES_POSITION] ?: "") }.getOrDefault(d.position),
            bold = p[SUBTITLES_BOLD] ?: d.bold,
        )
    }

    /** Settings → Playback → Subtitles (spec 014). */
    suspend fun setSubtitles(next: SubtitleSettings) {
        context.store.edit { p ->
            p[SUBTITLES_DEFAULT_ON] = next.defaultOn
            p[SUBTITLES_LANGUAGE] = next.language
            p[SUBTITLES_LOOK] = next.look.name
            p[SUBTITLES_SIZE] = next.size.name
            p[SUBTITLES_POSITION] = next.position.name
            p[SUBTITLES_BOLD] = next.bold
        }
    }

    /** Remembers the subtitles chosen for a concert (a track signature or "off"); the newest 500 are kept. */
    suspend fun setSubtitleChoice(concertId: String, choice: String) {
        context.store.edit { p ->
            val next = (settingsOf(p).subtitleChoices - concertId) + (concertId to choice)
            p[SUBTITLE_CHOICES] = settingsJson.encodeToString(next.entries.toList().takeLast(500).associate { it.key to it.value })
        }
    }

    /** Remembers (or with null forgets: Automatic) the picture shape chosen for a concert; the newest 500 are kept. */
    suspend fun setPictureShape(concertId: String, shape: String?) {
        context.store.edit { p ->
            val now = settingsOf(p).pictureShapes - concertId
            val next = if (shape == null) now else (now + (concertId to shape))
            p[PICTURE_SHAPES] = settingsJson.encodeToString(next.entries.toList().takeLast(500).associate { it.key to it.value })
        }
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

    /** Restores a settings backup (spec 007): servers without passwords, shares, catalog folder, audio mode. */
    suspend fun restore(backup: app.concertvault.tv.data.backup.SettingsBackup) {
        editShares { backup.restoreOnto(it) }
        context.store.edit { p ->
            // Library folders (spec 005): this TV's stay, the copy's are added; lookups only on a TV without folders.
            val folders = p[LIBRARY_FOLDERS]?.let { runCatching { settingsJson.decodeFromString<List<LibraryFolderRef>>(it) }.getOrNull() }.orEmpty()
            val restored = backup.foldersOnto(folders)
            if (restored.size > folders.size) p[LIBRARY_FOLDERS] = settingsJson.encodeToString(restored)
            if (folders.isEmpty() && backup.lookupsOn) p[LOOKUPS_ON] = true
            p[AUDIO_MODE] = backup.audio.name
            backup.track?.let { t -> p[AUDIO_TRACK] = t.name }
            // The Mac's address only pre-fills pairing; the pairing itself is never in a backup.
            if ((p[ADDRESS] ?: "").isBlank() && backup.macAddress.isNotBlank()) p[ADDRESS] = backup.macAddress
        }
    }

    suspend fun setAudioTrack(pref: AudioTrackPref) {
        context.store.edit { it[AUDIO_TRACK] = pref.name }
    }

    /** Remembers (or with null forgets) the audio track chosen for a concert; the newest 500 are kept. */
    suspend fun setAudioChoice(concertId: String, signature: String?) {
        context.store.edit { p ->
            val now = settingsOf(p).audioChoices - concertId
            val next = if (signature == null) now else (now + (concertId to signature))
            p[AUDIO_CHOICES] = settingsJson.encodeToString(next.entries.toList().takeLast(500).associate { it.key to it.value })
        }
    }

    suspend fun setAudioMode(mode: AudioMode) {
        context.store.edit { it[AUDIO_MODE] = mode.name }
    }

    suspend fun setScreensaverMinutes(minutes: Int) {
        context.store.edit { it[SCREENSAVER_MINUTES] = minutes }
    }

    suspend fun setSongNameSeconds(seconds: Int) {
        context.store.edit { it[SONG_NAME_SECONDS] = seconds }
    }

    suspend fun setSetlistStyle(style: SetlistStyle) {
        context.store.edit { it[SETLIST_STYLE] = style.name }
    }

    suspend fun setScreensaverBetterSound(on: Boolean) {
        context.store.edit { it[SCREENSAVER_SOUND] = on }
    }

    suspend fun setScreensaverClock(on: Boolean) {
        context.store.edit { it[SCREENSAVER_CLOCK] = on }
    }

    suspend fun setScreensaverAnyBackdrop(on: Boolean) {
        context.store.edit { it[SCREENSAVER_ANY_BACKDROP] = on }
    }

    suspend fun setScreensaverShade(on: Boolean) {
        context.store.edit { it[SCREENSAVER_SHADE] = on }
    }

    /** Remembers a search (newest first, no repeats ignoring case, at most [RECENT_SEARCHES_MAX]). */
    suspend fun addRecentSearch(query: String) {
        val q = query.trim().replace(Regex("\\s+"), " ").take(100)
        if (q.length < 2) return
        context.store.edit { p ->
            val next = (listOf(q) + settingsOf(p).recentSearches.filterNot { it.equals(q, ignoreCase = true) }).take(RECENT_SEARCHES_MAX)
            p[RECENT_SEARCHES] = settingsJson.encodeToString(next)
        }
    }

    suspend fun setShowCollections(on: Boolean) {
        context.store.edit { it[SHOW_COLLECTIONS] = on }
    }

    suspend fun setLibraryFolders(folders: List<LibraryFolderRef>) {
        context.store.edit { it[LIBRARY_FOLDERS] = settingsJson.encodeToString(folders) }
    }

    suspend fun setLookupsOn(on: Boolean) {
        context.store.edit { it[LOOKUPS_ON] = on }
    }

    suspend fun setLookupKeys(tmdb: String, fanart: String) {
        context.store.edit {
            it[TMDB_KEY] = tmdb.trim()
            it[FANART_KEY] = fanart.trim()
        }
    }

    suspend fun setCarriedOver(done: Boolean) {
        context.store.edit { it[LIBRARY_CARRIED_OVER] = done }
    }

    suspend fun setLastScanAt(iso: String) {
        context.store.edit { it[LAST_SCAN_AT] = iso }
    }

    suspend fun setPlayNext(on: Boolean) {
        context.store.edit { it[PLAY_NEXT] = on }
    }

    suspend fun setShowMembers(on: Boolean) {
        context.store.edit { it[SHOW_MEMBERS] = on }
    }

    suspend fun setStartupSound(on: Boolean) {
        context.store.edit { it[STARTUP_SOUND] = on }
    }
}
