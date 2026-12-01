package app.concertvault.tv.ui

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
import app.concertvault.tv.data.NasConnection
import app.concertvault.tv.data.PlayableFile
import app.concertvault.tv.data.nas.NasClient
import app.concertvault.tv.ui.theme.Palette

/** The file Phase 0 of spec 003 plays: the biggest remux on the NAS (22 GB, AVC, DTS-HD MA 5.1). */
private const val TEST_PATH =
    "disk/Music Video/HD/Michael Jackson/This Is It/Michael.Jacksons.This.Is.It.2009.1080p.BluRay.REMUX.AVC.DTS-HD.MA.5.1-EPSiLON.mkv"

/** A one-file "concert" streamed straight from the NAS over WebDAV, and the Basic login header for it. */
data class NasTest(val concert: ConcertDetail, val headers: Map<String, String>)

/**
 * Phase 0 of spec 003 (phase0-results.md): plays one file straight from the NAS over WebDAV with the
 * login saved in Settings → Connection, to check start time, seeking and sound on the TV.
 */
@Composable
fun NasTestScreen(nas: NasConnection?, onPlay: (NasTest) -> Unit) {
    var path by remember { mutableStateOf(TEST_PATH) }

    fun play() {
        val client = NasClient(nas ?: return)
        val file = PlayableFile(id = "nas-test", url = client.url(path), container = path.substringAfterLast('.').uppercase())
        val concert = ConcertDetail(id = "nas-test", artist = "NAS test", title = path.substringAfterLast('/'), mediaType = "video", available = true, playlist = listOf(file))
        onPlay(NasTest(concert, client.authHeader))
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 32.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(stringResource(R.string.nas_test_title), style = MaterialTheme.typography.headlineMedium)
        Text(
            stringResource(if (nas == null) R.string.nas_test_no_nas else R.string.nas_test_hint),
            style = MaterialTheme.typography.bodyLarge,
            color = Palette.TextMuted,
            modifier = Modifier.width(760.dp),
        )
        TvTextField(stringResource(R.string.nas_test_path), path, { path = it }, width = 860.dp)
        PillButton(stringResource(R.string.play), onClick = ::play, icon = Icons.Play, primary = true, enabled = nas != null)
    }
}
