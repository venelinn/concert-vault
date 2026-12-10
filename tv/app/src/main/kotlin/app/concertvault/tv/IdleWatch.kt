package app.concertvault.tv

import android.os.SystemClock
import android.view.KeyEvent

/**
 * The last key press anywhere in the app (spec 008: the screensaver starts after a quiet while), and,
 * while the screensaver shows, who takes the keys before the focused screen sees them.
 */
class IdleWatch {
    /** [SystemClock.elapsedRealtime] of the last key. Plain (not Compose state): keys must not recompose the app. */
    @Volatile
    var lastInput = SystemClock.elapsedRealtime()
        private set

    /** Takes a key before the app does; true = handled (the screen under it never sees it). */
    var intercept: ((KeyEvent) -> Boolean)? = null

    fun dispatch(event: KeyEvent): Boolean {
        lastInput = SystemClock.elapsedRealtime()
        return intercept?.invoke(event) == true
    }
}
