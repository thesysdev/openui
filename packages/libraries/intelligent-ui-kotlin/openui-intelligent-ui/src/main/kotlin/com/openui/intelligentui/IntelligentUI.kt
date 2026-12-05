// The Intelligent UI library: upstream's @openuidev/intelligent-ui-library as the model sees it.
// Root `Col`; the components and the groups each in upstream's order (lib/library.ts, lib/defineComponents.ts).
// Upstream's YouTube and HtmlView are left out: they need a web view.
package com.openui.intelligentui

import com.openui.compose.OpenUIComponentDefinition
import com.openui.compose.OpenUIGroup
import com.openui.compose.OpenUILibrary
import com.openui.intelligentui.drawing.*
import com.openui.intelligentui.functions.intelligentUIFunctions

private val layout: List<OpenUIComponentDefinition> = listOf(OIUColComponent, OIURowComponent, OIUBoxComponent, OIUGridComponent, OIUCardComponent, OIUCarouselComponent, OIUPopoverComponent, OIUDividerComponent, OIUSpacerComponent)
private val text: List<OpenUIComponentDefinition> = listOf(OIUTitleComponent, OIUTextComponent, OIUCaptionComponent, OIULabelComponent, OIUBadgeComponent, OIULinkComponent, OIUListComponent, OIUListItemComponent, OIUMarkdownComponent, OIUQuoteComponent, OIUCodeComponent, OIUMathComponent)
private val inputs: List<OpenUIComponentDefinition> = listOf(OIUButtonComponent, OIUIconButtonComponent, OIUPressableComponent, OIUInputComponent, OIUTextAreaComponent, OIUSelectComponent, OIUSegmentedControlComponent, OIUSliderComponent, OIUCheckboxComponent, OIURadioGroupComponent, OIUDatePickerComponent, OIUTimerComponent, OIUFormComponent)
private val mediaAndData: List<OpenUIComponentDefinition> = listOf(OIUImageComponent, OIUIconComponent, OIUTableComponent, OIUChartComponent)
private val play: List<OpenUIComponentDefinition> = listOf(OIUFlashcardComponent, OIUCelebrationComponent)
private val drawing: List<OpenUIComponentDefinition> = listOf(OIUSvgComponent, OIUGComponent, OIUCircleComponent, OIUEllipseComponent, OIURectComponent, OIULineComponent, OIUPathComponent, OIUPolylineComponent, OIUPolygonComponent, OIUSvgTextComponent)

// The registry lists the drawing group in a different order from its prompt group, as upstream does.
private val drawingRegistry: List<OpenUIComponentDefinition> = listOf(OIUSvgComponent, OIUCircleComponent, OIUEllipseComponent, OIURectComponent, OIULineComponent, OIUPathComponent, OIUPolylineComponent, OIUPolygonComponent, OIUSvgTextComponent, OIUGComponent)

private val library: OpenUILibrary by lazy {
    Lucide.warm()
    OpenUILibrary(
        root = OIUColComponent,
        components = layout + text + inputs + mediaAndData + play + drawingRegistry,
        functions = intelligentUIFunctions,
        componentGroups = listOf(
            OpenUIGroup(
                "Layout", layout,
                notes = listOf(
                    "- gap and padding count 4px steps. Length is px or a CSS length like \"50%\". Radius is \"sm\", \"md\", \"lg\", \"xl\", \"full\" or px.",
                    "- Color is \"ink\", \"muted\", \"faint\", \"surface\", \"info\", \"success\", \"warning\", \"danger\", \"purple\", \"pink\", \"chart1\" to \"chart6\", or a CSS color. As a background, status colors are soft tints.",
                ),
            ),
            OpenUIGroup("Text", text),
            OpenUIGroup(
                "Inputs", inputs,
                notes = listOf(
                    "- An input's first argument is its value, usually a \$variable that other statements read.",
                    "- Every input either changes something shown on the page, or sits in a Form whose submit Button sends a short first-person @ToAssistant (\"Help me choose a bike\"); the form values go with it. No dead inputs.",
                    "- In a Form, a field's last argument rules is checked before the form sends, and an error shows under the field. Rules is {required?, min?, max?, minLength?, maxLength?, email?, url?, numeric?, pattern?}: Input(\$email, \"Email\", \"text\", null, {required: true, email: true}).",
                ),
            ),
            OpenUIGroup("Media and data", mediaAndData),
            OpenUIGroup("Play", play),
            OpenUIGroup("Drawing", drawing),
        ),
    )
}

/**
 * The Intelligent UI library: pass it to `OpenUIView(..., library = OpenUILibrary.IntelligentUI)`, or
 * `extend` it with your own components. Built once; the same instance every time.
 */
public val OpenUILibrary.Companion.IntelligentUI: OpenUILibrary get() = library
