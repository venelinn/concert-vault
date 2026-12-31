package app.concertvault.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Border
import androidx.tv.material3.Card
import androidx.tv.material3.CardDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import app.concertvault.tv.R
import app.concertvault.tv.data.TvMember
import app.concertvault.tv.data.TvMembers
import app.concertvault.tv.ui.theme.Palette
import coil3.compose.AsyncImage

private val PHOTO = 120.dp
private val TILE = 156.dp

/**
 * The band's members on a concert's page (spec 017): "In this concert" (the lineup on its date) or
 * "Members", as round photos with the name and, muted, what they play. Like a streaming app's cast row.
 */
@Composable
fun MembersRow(
    members: TvMembers,
    modifier: Modifier = Modifier,
    /** Smaller photos (a setlist follows), so the concert page mostly fits on one screen. */
    compact: Boolean = false,
) {
    val photo = if (compact) 84.dp else PHOTO
    val tile = if (compact) 128.dp else TILE
    Column(modifier, verticalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 14.dp)) {
        Text(
            stringResource(if (members.kind == "lineup") R.string.members_in_this_concert else R.string.members_title),
            style = MaterialTheme.typography.titleSmall,
            modifier = Modifier.padding(start = 48.dp),
        )
        LazyRow(
            contentPadding = PaddingValues(horizontal = 48.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(members.list, key = { it.id }) { MemberTile(it, photo, tile, compact) }
            if (members.more > 0) {
                item {
                    Box(Modifier.width(tile).height(photo), contentAlignment = Alignment.Center) {
                        Text(stringResource(R.string.members_more, members.more), style = MaterialTheme.typography.bodyMedium, color = Palette.TextMuted)
                    }
                }
            }
        }
        if (members.list.any { it.photo != null }) {
            Text(stringResource(R.string.members_credit), style = MaterialTheme.typography.labelSmall, color = Palette.TextMuted, modifier = Modifier.padding(start = 48.dp))
        }
    }
}

@Composable
private fun MemberTile(member: TvMember, photo: androidx.compose.ui.unit.Dp = PHOTO, tile: androidx.compose.ui.unit.Dp = TILE, compact: Boolean = false) {
    val backend = LocalBackend.current
    val tint = toneColor(member.tone)
    Column(Modifier.width(tile), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(if (compact) 2.dp else 4.dp)) {
        // Focus only highlights (no person page in this version).
        Card(
            onClick = {},
            modifier = Modifier.size(photo),
            shape = CardDefaults.shape(CircleShape),
            scale = CardDefaults.scale(focusedScale = 1.08f),
            border = CardDefaults.border(focusedBorder = Border(BorderStroke(3.dp, Palette.Text), shape = CircleShape)),
            colors = CardDefaults.colors(containerColor = tint.copy(alpha = 0.22f).compositeOver(Palette.SurfaceRaised)),
        ) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                if (member.photo != null) {
                    AsyncImage(
                        model = backend.api.resolve(member.photo),
                        imageLoader = backend.images,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize().background(Palette.SurfaceRaised, CircleShape),
                    )
                } else {
                    Text(member.initials, style = if (compact) MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineMedium, color = tint)
                }
            }
        }
        Text(
            member.name,
            style = MaterialTheme.typography.bodyMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = if (compact) 4.dp else 6.dp),
        )
        if (member.roles.isNotEmpty()) {
            Text(
                member.roles.joinToString(", "),
                style = MaterialTheme.typography.labelMedium,
                color = Palette.TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** The initials circle's tint (tone 1–6), the same hues as the web's `tone-tint`. */
private fun toneColor(tone: Int): Color = Color.hsl(hue = (15f + 60f * (tone.coerceIn(1, 6) - 1)) % 360f, saturation = 0.42f, lightness = 0.68f)
