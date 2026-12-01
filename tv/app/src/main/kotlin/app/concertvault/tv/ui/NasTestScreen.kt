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
import app.concertvault.tv.data.smb.SmbLogin
import app.concertvault.tv.data.smb.SmbTarget
import app.concertvault.tv.ui.theme.Palette

/** The file Phase 0 of spec 003 plays: the biggest remux on the NAS (22 GB, AVC, DTS-HD MA 5.1). */
private const val TEST_PATH =
    "disk/Music Video/HD/Michael Jackson/This Is It/Michael.Jacksons.This.Is.It.2009.1080p.BluRay.REMUX.AVC.DTS-HD.MA.5.1-EPSiLON.mkv"

/** A one-file "concert" on an SMB share, and the login for its server. */
data class SmbTest(val concert: ConcertDetail, val host: String, val login: SmbLogin)

/**
 * SMB playback test (spec 003 Phase 0b): plays one file straight from a file share (the NAS, or a
 * folder the Mac shares) over SMB. Server and login default to the saved NAS; the password for
 * another server is typed here and kept in memory for this test only.
 */
@Composable
fun NasTestScreen(nas: NasConnection?, last: List<String>, onPlay: (SmbTest, path: String) -> Unit) {
    // The last login typed here (saved on this TV), else the saved NAS.
    var host by remember { mutableStateOf(last.getOrNull(0) ?: nas?.address?.substringBefore(':') ?: "10.0.1.12") }
    var user by remember { mutableStateOf(last.getOrNull(1) ?: nas?.user ?: "") }
    var password by remember { mutableStateOf(last.getOrNull(2) ?: nas?.password ?: "") }
    var path by remember { mutableStateOf(last.getOrNull(3) ?: TEST_PATH) }

    fun play() {
        val h = host.trim()
        val file = PlayableFile(id = "smb-test", url = SmbTarget.uri(h, path), container = path.substringAfterLast('.').uppercase())
        val concert = ConcertDetail(id = "smb-test", artist = "SMB test", title = path.substringAfterLast('/'), mediaType = "video", available = true, playlist = listOf(file))
        onPlay(SmbTest(concert, h, SmbLogin(user.trim(), password)), path)
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 32.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text(stringResource(R.string.smb_test_title), style = MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.smb_test_hint), style = MaterialTheme.typography.bodyLarge, color = Palette.TextMuted, modifier = Modifier.width(760.dp))
        TvTextField(stringResource(R.string.smb_test_server), host, { host = it })
        TvTextField(stringResource(R.string.nas_test_user), user, { user = it })
        TvTextField(stringResource(R.string.nas_test_password), password, { password = it }, secret = true)
        TvTextField(stringResource(R.string.smb_test_path), path, { path = it }, width = 860.dp)
        PillButton(stringResource(R.string.play), onClick = ::play, icon = Icons.Play, primary = true, enabled = host.isNotBlank() && user.isNotBlank() && password.isNotEmpty())
    }
}
