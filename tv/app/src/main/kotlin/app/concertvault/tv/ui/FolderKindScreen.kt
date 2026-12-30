package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Icon
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.LibraryFolderRef
import app.concertvault.tv.ui.theme.Palette

/** The label of a library folder's kind (spec 005: concerts, documentaries or home videos). */
@Composable
fun folderKindLabel(kind: String): String = stringResource(
    when (kind) {
        LibraryFolderRef.KIND_DOCUMENTARIES -> R.string.folder_kind_documentaries
        LibraryFolderRef.KIND_HOME -> R.string.folder_kind_home
        else -> R.string.folder_kind_concerts
    },
)

/**
 * What a library folder holds (spec 005 FR-003a), laid out like Settings: asked right after a folder is
 * picked ([isNew]: only the kind), and the folder's own page later: kind, where it shows, scan, remove.
 */
@Composable
fun FolderKindScreen(
    path: String,
    kind: String,
    isNew: Boolean,
    onKind: (String) -> Unit,
    items: Int? = null,
    showEverywhere: Boolean = false,
    onShowEverywhere: ((Boolean) -> Unit)? = null,
    onScan: (() -> Unit)? = null,
    onRemove: (() -> Unit)? = null,
) {
    val first = remember { FocusRequester() }
    val scroll = rememberScrollState()
    // Focus the chosen kind, then keep the page at its top (focusing may scroll the header away).
    LaunchedEffect(Unit) {
        runCatching { first.requestFocus() }
        androidx.compose.runtime.withFrameNanos { }
        scroll.scrollTo(0)
    }
    var confirmRemove by remember { mutableStateOf(false) }
    // The OK that opened this page is released here: a TV button acts on key up, so presses in the
    // first moment belong to the previous screen and are ignored.
    val openedAt = remember { android.os.SystemClock.uptimeMillis() }
    fun ready() = android.os.SystemClock.uptimeMillis() - openedAt > 500

    val name = path.trimEnd('/').substringAfterLast('/')
    Column(
        Modifier.fillMaxSize().verticalScroll(scroll).padding(start = 112.dp, end = 112.dp, top = 40.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Header: which folder, where it is, how much is in it.
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(if (isNew) stringResource(R.string.folder_kind_title_new) else name, style = MaterialTheme.typography.headlineMedium)
            Text(
                path + (items?.let { "  ·  " + pluralStringResource(R.plurals.library_items, it, it) } ?: ""),
                style = MaterialTheme.typography.bodyLarge,
                color = Palette.TextMuted,
            )
        }

        // A new folder's page is already titled with the question: no group label repeating it.
        Group(if (isNew) null else stringResource(R.string.folder_group_kind)) {
            for (k in listOf(LibraryFolderRef.KIND_CONCERTS, LibraryFolderRef.KIND_DOCUMENTARIES, LibraryFolderRef.KIND_HOME)) {
                val selected = k == kind
                OptionRow(
                    title = folderKindLabel(k),
                    hint = stringResource(
                        when (k) {
                            LibraryFolderRef.KIND_DOCUMENTARIES -> R.string.folder_kind_documentaries_hint
                            LibraryFolderRef.KIND_HOME -> R.string.folder_kind_home_hint
                            else -> R.string.folder_kind_concerts_hint
                        },
                    ),
                    icon = when (k) {
                        LibraryFolderRef.KIND_DOCUMENTARIES -> Icons.Setlist
                        LibraryFolderRef.KIND_HOME -> Icons.Folder
                        else -> Icons.Nas
                    },
                    trailing = { if (selected && !isNew) Icon(Icons.Check, contentDescription = null, tint = Palette.Accent, modifier = Modifier.size(22.dp)) },
                    modifier = if (selected) Modifier.focusRequester(first) else Modifier,
                    onClick = { if (ready()) onKind(k) },
                )
            }
        }

        if (!isNew && kind == LibraryFolderRef.KIND_HOME && onShowEverywhere != null) {
            Group(stringResource(R.string.folder_group_where)) {
                OptionRow(
                    title = stringResource(R.string.folder_show_everywhere),
                    hint = stringResource(if (showEverywhere) R.string.folder_show_everywhere_on_hint else R.string.folder_show_everywhere_off_hint),
                    icon = Icons.Next,
                    trailing = { Switch(showEverywhere) },
                    onClick = { if (ready()) onShowEverywhere(!showEverywhere) },
                )
            }
        }

        if (!isNew) {
            Group(stringResource(R.string.folder_group_folder)) {
                onScan?.let { scan ->
                    OptionRow(
                        title = stringResource(R.string.library_scan_folder),
                        hint = null,
                        icon = Icons.Next,
                        onClick = { if (ready()) scan() },
                    )
                }
                onRemove?.let { remove ->
                    // First OK asks, second OK removes; moving away cancels.
                    OptionRow(
                        title = stringResource(if (confirmRemove) R.string.folder_remove_confirm else R.string.library_remove_confirm),
                        hint = stringResource(R.string.library_remove_hint),
                        icon = Icons.Close,
                        color = Palette.Error,
                        modifier = Modifier.onFocusChanged { if (!it.isFocused) confirmRemove = false },
                        onClick = {
                            if (ready()) {
                                if (confirmRemove) remove() else confirmRemove = true
                            }
                        },
                    )
                }
            }
        }
    }
}

/** A titled card of rows, as in Settings. */
@Composable
private fun Group(title: String?, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (title != null) Text(title.uppercase(), style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted, modifier = Modifier.padding(start = 4.dp))
        Column(
            Modifier.width(1100.dp).background(Palette.Surface, RoundedCornerShape(16.dp)).padding(6.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) { content() }
    }
}

/** One row: icon, title and a one-line hint, and something on the right (a check, a switch). */
@Composable
private fun OptionRow(
    title: String,
    hint: String?,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = Palette.Text,
    trailing: @Composable () -> Unit = {},
) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            focusedContainerColor = Palette.SurfaceRaised,
            contentColor = color,
            focusedContentColor = color,
        ),
    ) {
        Row(
            Modifier.padding(horizontal = 20.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Icon(icon, contentDescription = null, tint = if (color == Palette.Text) Palette.TextMuted else color, modifier = Modifier.size(22.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, color = color)
                hint?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted, maxLines = 1) }
            }
            trailing()
        }
    }
}

/** An on/off switch: a small track with a thumb. */
@Composable
private fun Switch(on: Boolean) {
    Box(
        Modifier.width(44.dp).background(if (on) Palette.Accent else Palette.SurfaceRaised, RoundedCornerShape(50)).padding(3.dp),
        contentAlignment = if (on) Alignment.CenterEnd else Alignment.CenterStart,
    ) {
        Box(Modifier.size(18.dp).background(Palette.Text, CircleShape))
    }
}
