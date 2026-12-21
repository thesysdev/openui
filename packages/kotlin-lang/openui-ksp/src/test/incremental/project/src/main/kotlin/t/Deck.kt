package t

import androidx.compose.runtime.Composable
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIModel
import t2.*

/** A deck: it names BoxComponent, generated from Box.kt, so it is processed in a later round. */
@OpenUIComponent
@Composable
fun Deck(cards: List<BoxComponent>, tone: Tone = Tone.calm, lead: Lead? = null) {}

/** A model that names a generated class: also a later round. */
@OpenUIModel
data class Lead(val card: BoxComponent)
