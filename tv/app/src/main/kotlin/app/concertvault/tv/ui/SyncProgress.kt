package app.concertvault.tv.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.ui.theme.Palette

/** "Getting the catalog…" with a bar, percent and megabytes while the copy downloads. */
@Composable
fun SyncProgress(progress: Pair<Long, Long>?) {
    val (done, total) = progress ?: (0L to 0L)
    val share = if (total > 0) (done.toFloat() / total).coerceIn(0f, 1f) else 0f
    val shown by animateFloatAsState(share, label = "sync")
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(stringResource(R.string.nas_syncing), style = MaterialTheme.typography.titleLarge)
            Box(Modifier.width(520.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(Palette.Text.copy(alpha = 0.15f))) {
                Box(Modifier.fillMaxHeight().fillMaxWidth(shown).background(Palette.Accent))
            }
            if (total > 0) {
                Text(
                    stringResource(R.string.nas_syncing_progress, (share * 100).toInt(), mb(done), mb(total)),
                    style = MaterialTheme.typography.bodyLarge,
                    color = Palette.TextMuted,
                )
            }
            Text(stringResource(R.string.nas_syncing_first), style = MaterialTheme.typography.bodySmall, color = Palette.TextMuted)
        }
    }
}

private fun mb(bytes: Long) = "%.0f MB".format(bytes / 1_000_000.0)
