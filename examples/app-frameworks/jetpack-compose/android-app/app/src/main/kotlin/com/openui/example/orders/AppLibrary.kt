package com.openui.example.orders

import com.openui.compose.OpenUILibrary
import com.openui.intelligentui.IntelligentUI

// The library the model writes for, and the one `./gradlew :app:openuiExportSpec` exports for the
// backend's prompt. The export loads this file on the JVM: keep its top-level declarations free of
// Android classes (OrderRow's composable lives in its own file).

/**
 * Intelligent UI's components and functions, as published, plus the app's own: the `OrderRow`
 * component and the `get_orders` tool, which openui-ksp generates into `AppOpenUI` from their
 * `@OpenUIComponent` and `@OpenUITool` declarations.
 */
val AppLibrary: OpenUILibrary = OpenUILibrary.IntelligentUI.extend(AppOpenUI)
