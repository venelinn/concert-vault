package app.concertvault.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.window.DialogProperties
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.Playlist
import app.concertvault.tv.data.PlaylistItem
import app.concertvault.tv.data.newPlaylist
import app.concertvault.tv.data.with
import app.concertvault.tv.data.without
import app.concertvault.tv.ui.theme.Palette
import kotlinx.coroutines.launch

/**
 * "Save to playlist" (spec 011 US1/US2), a sidebar like the player's setlist, YouTube style: the owner's playlists with a tick on those that
 * hold [item]; OK ticks or unticks (saved at once), and "New playlist" makes one with the item in it.
 * [onSave] stores a whole playlist and returns false when that failed (the tick flips back).
 */
@Composable
fun SavePlaylistDialog(
    item: PlaylistItem,
    /** The song's name when saving one song; null for a whole concert. */
    song: String?,
    playlists: List<Playlist>,
    onSave: suspend (Playlist) -> Boolean,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var lists by remember { mutableStateOf(playlists.filterNot { it.auto }) }
    var name by remember { mutableStateOf("") }
    var failed by remember { mutableStateOf(false) }
    val first = remember { FocusRequester() }

    fun store(next: Playlist, undo: List<Playlist>) {
        failed = false
        scope.launch {
            if (!onSave(next)) {
                lists = undo
                failed = true
            }
        }
    }

    // A sidebar like the player's setlist panel: right edge, dark glass, lighter row under the remote.
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        var shown by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { shown = true }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterEnd) {
            AnimatedVisibility(shown, enter = slideInHorizontally { it / 3 } + fadeIn()) {
                Column(
                    Modifier
                        .fillMaxHeight()
                        .width(320.dp)
                        .padding(16.dp)
                        .clip(RoundedCornerShape(20.dp))
                        .background(Color.Black.copy(alpha = 0.78f))
                        .padding(vertical = 12.dp),
                ) {
                    Text(stringResource(R.string.playlist_save_title), style = MaterialTheme.typography.titleMedium, color = Palette.TextMuted, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
                    song?.let {
                        Text(it, style = MaterialTheme.typography.labelLarge, color = Palette.Text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 24.dp, end = 24.dp, bottom = 6.dp))
                    }
                    LazyColumn(
                        Modifier.weight(1f, fill = false),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(lists, key = { it.id }) { p ->
                            val on = p.items.any { it.key == item.key }
                            PlaylistTick(
                                name = p.name,
                                on = on,
                                modifier = if (p == lists.first()) Modifier.focusRequester(first) else Modifier,
                                onClick = {
                                    val before = lists
                                    val next = if (on) p.without(item) else p.with(item)
                                    lists = lists.map { if (it.id == p.id) next else it }
                                    store(next, before)
                                },
                            )
                        }
                    }
                    Column(Modifier.padding(horizontal = 24.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        val create = {
                            if (name.isNotBlank()) {
                                val made = newPlaylist(name, item)
                                val before = lists
                                lists = listOf(made) + lists
                                name = ""
                                store(made, before)
                            }
                        }
                        TvTextField(
                            label = stringResource(R.string.playlist_new),
                            value = name,
                            onValueChange = { name = it.take(80) },
                            placeholder = stringResource(R.string.playlist_new_hint),
                            width = 272.dp,
                            onDone = create,
                            modifier = if (lists.isEmpty()) Modifier.focusRequester(first) else Modifier,
                        )
                        if (name.isNotBlank()) PillButton(stringResource(R.string.playlist_create), onClick = create)
                        if (failed) Text(stringResource(R.string.playlist_save_failed), style = MaterialTheme.typography.bodySmall, color = Palette.Error)
                    }
                }
            }
        }
    }
    // After the panel has slid in (its rows exist by then).
    LaunchedEffect(Unit) {
        repeat(10) {
            kotlinx.coroutines.delay(50)
            if (runCatching { first.requestFocus() }.isSuccess) return@LaunchedEffect
        }
    }
}

@Composable
private fun PlaylistTick(name: String, on: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            // As the setlist panel: focus is a slightly lighter row, not a white one.
            containerColor = Color.Transparent,
            focusedContainerColor = Color.White.copy(alpha = 0.16f),
            contentColor = Color.White,
            focusedContentColor = Color.White,
        ),
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(
                Modifier.size(20.dp)
                    .then(if (on) Modifier.background(Palette.Accent, RoundedCornerShape(5.dp)) else Modifier.border(2.dp, Color.White.copy(alpha = 0.55f), RoundedCornerShape(5.dp))),
                contentAlignment = Alignment.Center,
            ) {
                if (on) Icon(Icons.CheckBold, contentDescription = null, modifier = Modifier.size(14.dp), tint = Color.White)
            }
            Text(name, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
