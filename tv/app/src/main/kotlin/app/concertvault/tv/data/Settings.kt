package app.concertvault.tv.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** How multichannel audio reaches the speakers (research T5). */
enum class AudioMode { Auto, DecodeOnTv }

/** What the app remembers between launches: the Mac's address, the access token, audio mode. */
data class TvSettings(val address: String, val token: String, val audioMode: AudioMode) {
    val isConnected get() = address.isNotBlank() && token.isNotBlank()
}

private val Context.store by preferencesDataStore(name = "settings")

private val ADDRESS = stringPreferencesKey("address")
private val TOKEN = stringPreferencesKey("token")
private val AUDIO_MODE = stringPreferencesKey("audio_mode")

class SettingsRepository(private val context: Context) {
    val settings: Flow<TvSettings> = context.store.data.map { p ->
        TvSettings(
            address = p[ADDRESS] ?: "",
            token = p[TOKEN] ?: "",
            audioMode = runCatching { AudioMode.valueOf(p[AUDIO_MODE] ?: "") }.getOrDefault(AudioMode.Auto),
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

    suspend fun setAudioMode(mode: AudioMode) {
        context.store.edit { it[AUDIO_MODE] = mode.name }
    }
}
