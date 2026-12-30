package app.concertvault.tv.data.backup

import app.concertvault.tv.data.AudioMode
import app.concertvault.tv.data.FileShares
import app.concertvault.tv.data.SmbServer
import app.concertvault.tv.player.AudioTrackPref
import java.time.Instant
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The TV's settings without any password (spec 007 FR-025–FR-028): file servers, which server serves
 * each share, the catalog folder, audio mode and the paired Mac's address. Kept in the catalog folder
 * as [FILE_NAME], so a reinstalled or new TV restores everything and only asks for each server's password.
 */
@Serializable
data class SettingsBackup(
    val format: Int = FORMAT,
    val savedAt: String,
    val deviceName: String = "",
    val servers: List<ServerBackup> = emptyList(),
    val syncShare: String = "",
    val shareHosts: Map<String, String> = emptyMap(),
    val audioMode: String = AudioMode.Auto.name,
    /** Settings → Playback → Audio track (absent in older backups). */
    val audioTrack: String? = null,
    val macAddress: String = "",
    /**
     * The TV's own library folders (spec 005 contracts/concertio-folder.md; absent in older copies). A
     * server's port travels inside its host ("nas.local:4445"). Online lookup keys are never in a copy.
     */
    val libraryFolders: List<app.concertvault.tv.data.LibraryFolderRef> = emptyList(),
    val lookupsOn: Boolean = false,
) {
    /** A file server without its password. */
    @Serializable
    data class ServerBackup(val id: String, val name: String, val host: String, val user: String)

    companion object {
        const val FORMAT = 1
        const val FILE_NAME = "tv-settings.json"
        private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; prettyPrint = true }

        fun of(
            shares: FileShares,
            audioMode: AudioMode,
            macAddress: String,
            deviceName: String,
            now: Instant = Instant.now(),
            audioTrack: AudioTrackPref? = null,
            library: app.concertvault.tv.data.LibrarySettings? = null,
        ) = SettingsBackup(
            savedAt = now.toString(),
            deviceName = deviceName.take(60),
            servers = shares.servers.map { ServerBackup(it.id, it.name, it.host, it.user) },
            syncShare = shares.syncShare,
            shareHosts = shares.shareHosts,
            audioMode = audioMode.name,
            audioTrack = audioTrack?.name,
            macAddress = macAddress,
            libraryFolders = library?.folders.orEmpty(),
            lookupsOn = library?.lookupsOn == true,
        )

        /** The backup, or null when the text isn't one this app understands. */
        fun parse(text: String?): SettingsBackup? =
            text?.let { runCatching { json.decodeFromString<SettingsBackup>(it) }.getOrNull() }?.takeIf { it.format == FORMAT }
    }

    fun encode(): String = json.encodeToString(this)

    val audio: AudioMode get() = runCatching { AudioMode.valueOf(audioMode) }.getOrDefault(AudioMode.Auto)

    val track: AudioTrackPref? get() = audioTrack?.let { runCatching { AudioTrackPref.valueOf(it) }.getOrNull() }

    /**
     * The file shares after restoring onto [current]: the backup's servers, keeping a password this TV
     * already has for the same server (same host and user), else empty, to be typed once.
     */
    /** The library folders after restoring onto [current]: this TV's, plus the copy's it doesn't have. */
    fun foldersOnto(current: List<app.concertvault.tv.data.LibraryFolderRef>): List<app.concertvault.tv.data.LibraryFolderRef> =
        current + libraryFolders.filter { b -> current.none { it.share.equals(b.share, ignoreCase = true) && it.path.trim('/').equals(b.path.trim('/'), ignoreCase = true) } }

    /** Whether restoring would bring anything this TV doesn't have: servers or library folders. */
    fun knowsMore(shares: FileShares, folders: List<app.concertvault.tv.data.LibraryFolderRef>): Boolean =
        servers.any { b -> shares.servers.none { it.host.equals(b.host, ignoreCase = true) && it.user == b.user } } ||
            foldersOnto(folders).size > folders.size

    fun restoreOnto(current: FileShares): FileShares {
        val restored = servers.map { b ->
            val known = current.servers.firstOrNull { it.host.equals(b.host, ignoreCase = true) && it.user == b.user }
            SmbServer(id = b.id, name = b.name, host = b.host, user = b.user, password = known?.password.orEmpty())
        }
        // Servers added on this TV that the backup doesn't have stay too.
        val extra = current.servers.filter { c -> restored.none { it.host.equals(c.host, ignoreCase = true) && it.user == c.user } }
        val ids = (restored + extra).map { it.id }.toSet()
        return current.copy(
            servers = restored + extra,
            syncShare = syncShare.ifBlank { current.syncShare },
            shareHosts = shareHosts.filterValues { it in ids },
        )
    }
}
