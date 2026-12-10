package app.concertvault.tv.ui

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

enum class VoiceStatus { Idle, Listening, NotHeard, Denied }

/**
 * Speech to text with the TV's own recogniser, shown inside the search screen (no system overlay).
 * The microphone is open only between [start] and the end of what's said (or [stop]). [heard] follows
 * the words as they're recognised, so the search updates while speaking.
 */
class VoiceInput(private val context: Context) {
    var status by mutableStateOf(VoiceStatus.Idle)
    var heard by mutableStateOf<String?>(null)
        private set

    private var recognizer: SpeechRecognizer? = null

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) { status = VoiceStatus.Listening }
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
        override fun onPartialResults(partialResults: Bundle?) {
            first(partialResults)?.let { heard = it }
        }
        override fun onResults(results: Bundle?) {
            val said = first(results)
            if (said != null) heard = said
            status = if (said != null) VoiceStatus.Idle else VoiceStatus.NotHeard
        }
        override fun onError(error: Int) {
            Log.i(TAG, "recognizer error $error")
            status = when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> VoiceStatus.Denied
                SpeechRecognizer.ERROR_CLIENT -> VoiceStatus.Idle // stopped by us
                else -> VoiceStatus.NotHeard
            }
        }
    }

    private fun first(bundle: Bundle?): String? =
        bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }

    fun start() {
        val r = recognizer ?: runCatching { SpeechRecognizer.createSpeechRecognizer(context) }.getOrNull()?.also {
            it.setRecognitionListener(listener)
            recognizer = it
        }
        if (r == null) {
            status = VoiceStatus.NotHeard
            return
        }
        heard = null
        status = VoiceStatus.Listening
        r.startListening(
            Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1),
        )
    }

    fun stop() {
        recognizer?.cancel()
        status = VoiceStatus.Idle
    }

    fun release() {
        recognizer?.destroy()
        recognizer = null
    }

    private companion object {
        const val TAG = "VoiceInput"
    }
}
