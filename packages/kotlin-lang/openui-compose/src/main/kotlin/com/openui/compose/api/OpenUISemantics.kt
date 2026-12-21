package com.openui.compose

import androidx.compose.ui.semantics.SemanticsPropertyKey
import com.openui.lang.OpenUIInternalApi

/**
 * Semantics keys the libraries put on their pressables and fields, for OpenUI's own UI tests: find a
 * press target by [PressLabel] (a button's label, a list row's title) and a field by [FieldName] (an
 * input's `name`), then use the standard OnClick and SetText actions. Harness only (OpenUI's own render and layout tests): not public API.
 */
@OpenUIInternalApi
public object OpenUISemantics {
    /** The label a press is addressed by (a ListItem row is pressed by its title). */
    public val PressLabel: SemanticsPropertyKey<String> = SemanticsPropertyKey("OpenUIPressLabel")

    /** The `name` of a form field, on the node around its text field. */
    public val FieldName: SemanticsPropertyKey<String> = SemanticsPropertyKey("OpenUIFieldName")

    /** Layout inspection ([LocalOpenUILayoutInspection]): the component instance (an [OpenUINodeInfo.id]) this view draws. */
    public val LayoutNode: SemanticsPropertyKey<Long> = SemanticsPropertyKey("OpenUILayoutNode")

    /** Layout inspection: which part of its component this view is (`col<i>`, `cat<i>`, `legend<i>`, `affordance`). */
    public val LayoutPart: SemanticsPropertyKey<String> = SemanticsPropertyKey("OpenUILayoutPart")

    /** Layout inspection: where a component placed its child components, on the view marked [LayoutNode]. */
    public val LayoutItems: SemanticsPropertyKey<OpenUILayoutItems> = SemanticsPropertyKey("OpenUILayoutItems")
}
