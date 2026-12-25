package app.concertvault.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.tv.material3.Icon
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.ui.draw.clip
import app.concertvault.tv.data.PlayableFile
import app.concertvault.tv.data.Song
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.border
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage
import coil3.request.crossfade

/** "#2b3a55" → Color, or null. */
fun parseColor(hex: String?): Color? = hex?.let { runCatching { Color(android.graphics.Color.parseColor(it)) }.getOrNull() }

/** A small outlined label: "4K", "DTS 5.1", "2h 5min". */
@Composable
fun Chip(text: String, strong: Boolean = false) {
    Text(
        text,
        style = MaterialTheme.typography.labelMedium,
        color = if (strong) Palette.Background else Palette.Text,
        modifier = Modifier
            .background(if (strong) Palette.Text else Palette.Text.copy(alpha = 0.14f), RoundedCornerShape(4.dp))
            .padding(horizontal = 7.dp, vertical = 2.dp),
    )
}

/**
 * The picture tier ("4K", "HD", "SD") as everywhere on the web: a border in the tier's colour, a light
 * fill of it over dark, white text. [small] for the labels on cards.
 */
@Composable
fun ResolutionChip(tier: String, small: Boolean = false) {
    val tone = when (tier) {
        "4K" -> Palette.Uhd
        "HD" -> Palette.Hd
        "SD" -> Palette.Sd
        else -> Palette.Text.copy(alpha = 0.45f)
    }
    val shape = RoundedCornerShape(4.dp)
    Text(
        tier,
        style = if (small) MaterialTheme.typography.labelSmall else MaterialTheme.typography.labelMedium,
        color = Color.White,
        modifier = Modifier
            .background(Color.Black.copy(alpha = 0.55f), shape)
            .background(tone.copy(alpha = 0.3f), shape)
            .border(1.dp, tone, shape)
            .padding(horizontal = if (small) 5.dp else 7.dp, vertical = if (small) 1.dp else 2.dp),
    )
}

/** An outlined badge, as on the screensaver: the sound next to the picture tier. */
@Composable
fun OutlineChip(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelSmall,
        color = Palette.Text,
        modifier = Modifier
            .border(1.dp, Palette.Text.copy(alpha = 0.45f), RoundedCornerShape(4.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp),
    )
}

/** Chapters flagged for a review on the Mac (spec 010): accent-outlined, with the flag. */
@Composable
fun FlagChip(text: String) {
    Row(
        Modifier.border(1.dp, Palette.Accent.copy(alpha = 0.7f), RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(Icons.Flag, contentDescription = null, tint = Palette.Accent, modifier = Modifier.size(12.dp))
        Text(text, style = MaterialTheme.typography.labelSmall, color = Palette.Text)
    }
}

/**
 * The band's logo when there is one, else its name in large type. A logo that can't be loaded (e.g. a
 * sync switched to a catalog whose new logo files haven't arrived yet) also shows the name.
 */
/** The web's `isVarious`: the artist is "Various Artists" (case, accents and punctuation aside). */
fun isVarious(artist: String?): Boolean =
    artist != null && java.text.Normalizer.normalize(artist, java.text.Normalizer.Form.NFKD).replace(Regex("\\p{M}"), "").lowercase().replace(Regex("[^a-z0-9]+"), " ").trim() == "various artists"

/**
 * What names a concert, and the line under it. "Various Artists" says little, so the show's title takes
 * its place and the artist goes under it (as on the web). Not when a logo stands for the artist.
 */
fun headline(artist: String?, show: String?, logo: String? = null): Pair<String?, String?> =
    if (logo == null && show != null && isVarious(artist)) show to artist else artist to show

@Composable
fun BandTitle(artist: String?, logo: String?, maxWidth: Dp, maxHeight: Dp, modifier: Modifier = Modifier) {
    val backend = LocalBackend.current
    var failed by androidx.compose.runtime.remember(logo) { androidx.compose.runtime.mutableStateOf(false) }
    if (logo != null && !failed) {
        Box(modifier.widthIn(max = maxWidth).heightIn(max = maxHeight), contentAlignment = Alignment.CenterStart) {
            AsyncImage(
                model = backend.api.resolve(logo),
                imageLoader = backend.images,
                contentDescription = artist,
                contentScale = ContentScale.Fit,
                alignment = Alignment.CenterStart,
                onError = { failed = true },
            )
        }
    } else {
        Text(artist ?: "", style = MaterialTheme.typography.displaySmall, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = modifier)
    }
}

/**
 * Compact pill button for the remote: [primary] is solid white (the main action), otherwise a
 * translucent pill that turns white when focused.
 */
@Composable
fun PillButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: androidx.compose.ui.graphics.vector.ImageVector? = null,
    primary: Boolean = false,
    enabled: Boolean = true,
) {
    androidx.tv.material3.Surface(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier,
        shape = androidx.tv.material3.ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = androidx.tv.material3.ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        colors = androidx.tv.material3.ClickableSurfaceDefaults.colors(
            containerColor = if (primary) Palette.Text.copy(alpha = 0.9f) else Palette.Text.copy(alpha = 0.14f),
            contentColor = if (primary) Palette.Background else Palette.Text,
            focusedContainerColor = Palette.Text,
            focusedContentColor = Palette.Background,
            disabledContainerColor = Palette.Text.copy(alpha = 0.06f),
            disabledContentColor = Palette.TextMuted,
        ),
    ) {
        androidx.compose.foundation.layout.Row(
            Modifier.padding(start = if (icon != null) 14.dp else 18.dp, end = 18.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(7.dp),
        ) {
            icon?.let { androidx.tv.material3.Icon(it, contentDescription = null, modifier = Modifier.padding(0.dp).then(Modifier.heightIn(max = 15.dp).widthIn(max = 15.dp))) }
            Text(label, style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** A round, icon-only button ([label] is read out by TalkBack), to keep the button row short. */
@Composable
fun IconPillButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    size: androidx.compose.ui.unit.Dp = 36.dp,
    /** Highlighted while something is on (e.g. the mic listening). */
    active: Boolean = false,
) {
    androidx.tv.material3.Surface(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.size(size),
        shape = androidx.tv.material3.ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        scale = androidx.tv.material3.ClickableSurfaceDefaults.scale(focusedScale = 1.1f),
        colors = androidx.tv.material3.ClickableSurfaceDefaults.colors(
            containerColor = if (active) Palette.Accent else Palette.Text.copy(alpha = 0.14f),
            contentColor = Palette.Text,
            focusedContainerColor = if (active) Palette.Accent else Palette.Text,
            focusedContentColor = if (active) Palette.Text else Palette.Background,
            disabledContainerColor = Palette.Text.copy(alpha = 0.06f),
            disabledContentColor = Palette.TextMuted,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            androidx.tv.material3.Icon(icon, contentDescription = label, modifier = Modifier.size(size * 0.45f))
        }
    }
}

