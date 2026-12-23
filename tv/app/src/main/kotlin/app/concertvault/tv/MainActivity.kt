package app.concertvault.tv

import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.tv.material3.LocalContentColor
import app.concertvault.tv.data.SettingsRepository
import app.concertvault.tv.ui.theme.ConcertVaultTheme
import app.concertvault.tv.ui.theme.Palette

class MainActivity : ComponentActivity() {
    private val idle = IdleWatch()

    // Every key passes here first: it resets the screensaver timer, and the screensaver takes keys
    // before the focused screen (so the key that wakes it never clicks what's under it).
    override fun dispatchKeyEvent(event: KeyEvent): Boolean = idle.dispatch(event) || super.dispatchKeyEvent(event)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Lets Compose see the keyboard's insets (TvTextField leaves typing mode when it closes). TVs have no system bars.
        enableEdgeToEdge()
        val repo = SettingsRepository(applicationContext)
        app.concertvault.tv.data.unnamedChapter = { n -> getString(R.string.chapter_number, n) }
        setContent {
            ConcertVaultTheme {
                // No Surface at the root, so give text its colour explicitly (light on the dark background).
                CompositionLocalProvider(LocalContentColor provides Palette.Text) {
                    Box(Modifier.fillMaxSize().background(Palette.Background)) {
                        App(repo, idle)
                    }
                }
            }
        }
    }
}
