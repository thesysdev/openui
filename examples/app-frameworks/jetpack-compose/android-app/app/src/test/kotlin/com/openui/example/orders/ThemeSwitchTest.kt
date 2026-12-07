package com.openui.example.orders

import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The top bar's switch moves the app between light and dark, starting from the system's setting. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ThemeSwitchTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun theSwitchTogglesBetweenLightAndDark() {
        compose.onNodeWithContentDescription("Switch to dark mode").performClick()
        compose.onNodeWithContentDescription("Switch to light mode").performClick()
        compose.onNodeWithContentDescription("Switch to dark mode").assertExists()
    }

    @Test
    @Config(qualifiers = "night")
    fun aDarkSystemStartsDark() {
        compose.onNodeWithContentDescription("Switch to light mode").assertExists()
    }

    @Test
    fun aPickedModeSurvivesRecreation() {
        compose.onNodeWithContentDescription("Switch to dark mode").performClick()
        compose.activityRule.scenario.recreate()
        compose.onNodeWithContentDescription("Switch to light mode").assertExists()
    }
}
