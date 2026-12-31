package app.concertvault.tv.ui

import androidx.compose.ui.input.key.utf16CodePoint
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import app.concertvault.tv.ui.theme.Palette

/**
 * A text field for the remote. Google TV opens the keyboard as soon as a text field is focused, so
 * moving through a form with the D-pad would fall into the keyboard. Instead the field is a
 * focusable box showing its value; OK opens the keyboard, and Done / Back close it and give focus
 * back to the box.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvTextField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    keyboardType: KeyboardType = KeyboardType.Text,
    secret: Boolean = false,
    /** Not [secret], but shown as dots with only its last [tail] characters once typed (API keys). */
    tail: Int = 0,
    width: Dp = 640.dp,
    onDone: (() -> Unit)? = null,
    /** A small icon at the start of the box (e.g. the search magnifier). */
    leadingIcon: androidx.compose.ui.graphics.vector.ImageVector? = null,
    /** False: the label isn't shown (the placeholder says what to type); it still names the field. */
    showLabel: Boolean = true,
) {
    var editing by remember { mutableStateOf(false) }
    // Opened with OK: show the on-screen keyboard. Opened by typing on a keyboard: don't (it would
    // take the D-pad, and Down would move through its keys instead of to the next field).
    var softKeyboard by remember { mutableStateOf(true) }
    // The text being edited, with the cursor: starts at the end of what's there.
    var field by remember { mutableStateOf(TextFieldValue(value, TextRange(value.length))) }
    var returnFocus by remember { mutableStateOf(false) }
    var hadFocus by remember { mutableStateOf(false) }
    val box = remember { FocusRequester() }
    val input = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val focusManager = LocalFocusManager.current
    val shape = RoundedCornerShape(8.dp)
    val textStyle = MaterialTheme.typography.bodyLarge.copy(fontSize = androidx.compose.ui.unit.TextUnit(14f, androidx.compose.ui.unit.TextUnitType.Sp))

    fun finish(submit: Boolean) {
        keyboard?.hide()
        hadFocus = false
        editing = false
        returnFocus = true
        if (submit) onDone?.invoke()
    }

    // The keyboard eats the first Back to close itself, so we never see that key: leave typing mode
    // when the keyboard goes away instead.
    val imeVisible = WindowInsets.isImeVisible
    var imeWasVisible by remember { mutableStateOf(false) }
    LaunchedEffect(imeVisible) {
        if (imeVisible) imeWasVisible = true
        else if (imeWasVisible && editing) {
            imeWasVisible = false
            finish(submit = false)
        }
    }

    LaunchedEffect(editing, returnFocus) {
        if (editing) {
            input.requestFocus()
            if (softKeyboard) keyboard?.show() else keyboard?.hide()
        } else if (returnFocus) {
            returnFocus = false
            box.requestFocus()
        }
    }

    Column(Modifier.then(if (showLabel) Modifier else Modifier.semantics { contentDescription = label }), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (showLabel) Text(label, style = MaterialTheme.typography.labelLarge, color = Palette.TextMuted)
        if (editing) {
            BasicTextField(
                value = field,
                onValueChange = {
                    field = it
                    if (it.text != value) onValueChange(it.text)
                },
                singleLine = true,
                // A password stays dots while it's typed too (it showed as plain text until the field closed).
                visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
                textStyle = textStyle.copy(color = Palette.Text),
                cursorBrush = SolidColor(Palette.Accent),
                keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = if (onDone != null) ImeAction.Done else ImeAction.Next, showKeyboardOnFocus = softKeyboard),
                keyboardActions = KeyboardActions(onDone = { finish(submit = true) }, onNext = { finish(submit = false) }),
                modifier = Modifier
                    .width(width)
                    .focusRequester(input)
                    // The first callback (before requestFocus lands) reports "not focused"; only a
                    // loss after the field actually had focus means the user moved away.
                    .onFocusChanged {
                        if (it.isFocused) {
                            hadFocus = true
                        } else if (hadFocus && editing && !returnFocus) {
                            hadFocus = false
                            editing = false
                        }
                    }
                    .onPreviewKeyEvent {
                        when {
                            it.key == Key.Back && it.type == KeyEventType.KeyUp -> {
                                finish(submit = false)
                                true
                            }
                            // Up/Down leave the field (a one-line field has no use for them).
                            (it.key == Key.DirectionDown || it.key == Key.DirectionUp) && it.type == KeyEventType.KeyDown -> {
                                keyboard?.hide()
                                imeWasVisible = false
                                focusManager.moveFocus(if (it.key == Key.DirectionDown) FocusDirection.Down else FocusDirection.Up)
                                true
                            }
                            else -> false
                        }
                    }
                    .border(2.dp, Palette.Accent, shape),
                // Same layout as the box below, so nothing jumps when typing starts.
                decorationBox = { inner ->
                    androidx.compose.foundation.layout.Row(
                        Modifier.padding(start = 14.dp, end = 14.dp, top = 10.dp, bottom = 10.dp),
                        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                    ) {
                        leadingIcon?.let {
                            androidx.tv.material3.Icon(it, contentDescription = null, tint = Palette.TextMuted, modifier = Modifier.width(16.dp))
                            androidx.compose.foundation.layout.Spacer(Modifier.width(10.dp))
                        }
                        androidx.compose.foundation.layout.Box(Modifier.weight(1f)) { inner() }
                    }
                },
            )
        } else {
            Surface(
                onClick = {
                    field = TextFieldValue(value, TextRange(value.length))
                    softKeyboard = true
                    editing = true
                },
                modifier = modifier.width(width).focusRequester(box)
                    // A keyboard (the emulator's, or a TV remote with keys): typing on a focused field
                    // starts editing with that character, no need to press OK first.
                    .onPreviewKeyEvent { e ->
                        if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                        val ch = e.utf16CodePoint
                        when {
                            // Keys can arrive faster than the edit box takes focus: build on [field]
                            // (not the caller's value, which updates a frame later) so none are lost.
                            e.key == Key.Backspace -> {
                                val base = if (editing) field.text else value
                                if (base.isEmpty()) return@onPreviewKeyEvent false
                                val next = base.dropLast(1)
                                field = TextFieldValue(next, TextRange(next.length))
                                onValueChange(next)
                                softKeyboard = false
                                editing = true
                                true
                            }
                            ch > 31 && ch != 127 && !Character.isISOControl(ch) -> {
                                val next = (if (editing) field.text else value) + String(Character.toChars(ch))
                                field = TextFieldValue(next, TextRange(next.length))
                                onValueChange(next)
                                softKeyboard = false
                                editing = true
                                true
                            }
                            else -> false
                        }
                    },
                shape = ClickableSurfaceDefaults.shape(shape),
                scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
                colors = ClickableSurfaceDefaults.colors(
                    containerColor = Palette.Background,
                    focusedContainerColor = Palette.Surface,
                    contentColor = Palette.Text,
                    focusedContentColor = Palette.Text,
                ),
                border = ClickableSurfaceDefaults.border(
                    border = Border(BorderStroke(2.dp, Palette.SurfaceRaised), shape = shape),
                    focusedBorder = Border(BorderStroke(2.dp, Palette.Accent), shape = shape),
                ),
            ) {
                val shown = when {
                    value.isEmpty() -> placeholder
                    secret -> PasswordVisualTransformation().filter(androidx.compose.ui.text.AnnotatedString(value)).text.text
                    tail > 0 && value.length > tail -> "•".repeat(value.length - tail) + value.takeLast(tail)
                    else -> value
                }
                androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    leadingIcon?.let {
                        androidx.tv.material3.Icon(it, contentDescription = null, tint = Palette.TextMuted, modifier = Modifier.padding(start = 14.dp).then(Modifier.width(16.dp)))
                    }
                    Text(
                        shown,
                        style = textStyle,
                        color = if (value.isEmpty()) Palette.TextMuted else Palette.Text,
                        maxLines = 1,
                        modifier = Modifier.padding(start = if (leadingIcon != null) 10.dp else 14.dp, end = 14.dp, top = 10.dp, bottom = 10.dp),
                    )
                }
            }
        }
    }
}
