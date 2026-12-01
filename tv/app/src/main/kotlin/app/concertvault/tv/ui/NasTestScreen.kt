package app.concertvault.tv.ui

import android.util.Base64
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.ConcertDetail
import app.concertvault.tv.data.PlayableFile
import app.concertvault.tv.ui.theme.Palette

/** The file Phase 0 of spec 003 plays: the biggest remux on the NAS (22 GB, AVC, DTS-HD MA 5.1). */
private const val TEST_PATH =
    "disk/Music Video/HD/Michael Jackson/This Is It/Michael.Jacksons.This.Is.It.2009.1080p.BluRay.REMUX.AVC.DTS-HD.MA.5.1-EPSiLON.mkv"

/** A one-file "concert" streamed straight from the NAS over WebDAV, and the Basic login header for it. */
data class NasTest(val concert: ConcertDetail, val headers: Map<String, String>)

/**
 * Phase 0 of spec 003 (phase0-results.md): plays one file straight from the NAS over WebDAV with
 * Basic auth, to check start time, seeking and sound on the TV. The password is typed here by the
 * owner and kept in memory only for this test.
 */
@Composable
fun NasTestScreen(onPlay: (NasTest) -> Unit) {
    var address by remember { mutableStateOf("10.0.1.12:5005") }
    var user by remember { mutableStateOf("concertvault-tv") }
    var password by remember { mutableStateOf("") }
    var path by remember { mutableStateOf(TEST_PATH) }

    fun play() {
        val encoded = path.trim('/').split('/').joinToString("/") { Uri.encode(it) }
        val login = Base64.encodeToString("$user:$password".toByteArray(), Base64.NO_WRAP)
        val file = PlayableFile(id = "nas-test", url = "http://${address.trim()}/$encoded", container = path.substringAfterLast('.').uppercase())
        val concert = ConcertDetail(id = "nas-test", artist = "NAS test", title = path.substringAfterLast('/'), mediaType = "video", available = true, playlist = listOf(file))
        onPlay(NasTest(concert, mapOf("Authorization" to "Basic $login")))
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 32.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(stringResource(R.string.nas_test_title), style = MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.nas_test_hint), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.width(760.dp))
        TvTextField(stringResource(R.string.nas_test_address), address, { address = it })
        TvTextField(stringResource(R.string.nas_test_user), user, { user = it })
        TvTextField(stringResource(R.string.nas_test_password), password, { password = it }, secret = true)
        TvTextField(stringResource(R.string.nas_test_path), path, { path = it }, width = 860.dp)
        PillButton(stringResource(R.string.play), onClick = ::play, icon = Icons.Play, primary = true, enabled = password.isNotEmpty())
    }
}

private typealias Uri = android.net.Uri
