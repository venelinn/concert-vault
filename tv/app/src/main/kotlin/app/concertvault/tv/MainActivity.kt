package app.concertvault.tv

import android.os.Bundle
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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Lets Compose see the keyboard's insets (TvTextField leaves typing mode when it closes). TVs have no system bars.
        enableEdgeToEdge()
        val repo = SettingsRepository(applicationContext)
        setContent {
            ConcertVaultTheme {
                // No Surface at the root, so give text its colour explicitly (light on the dark background).
                CompositionLocalProvider(LocalContentColor provides Palette.Text) {
                    Box(Modifier.fillMaxSize().background(Palette.Background)) {
                        App(repo)
                    }
                }
            }
        }
    }
}
