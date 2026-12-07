package com.openui.example.orders

import com.openui.compose.OpenUILibrary
import com.openui.intelligentui.IntelligentUI

// The library the model writes for, and the one `./gradlew :app:openuiExportSpec` exports for the
// backend's prompt. The export loads this file on the JVM: keep its top-level declarations free of
// Android classes.

/**
 * Intelligent UI's components and functions, as published. The app's own components and tools
 * (annotated with `@OpenUIComponent` and `@OpenUITool`) are generated into `AppOpenUI` by openui-ksp
 * and added with `OpenUILibrary.IntelligentUI.extend(AppOpenUI)`; openui-ksp writes that object
 * only once the app declares one.
 */
val AppLibrary: OpenUILibrary = OpenUILibrary.IntelligentUI
