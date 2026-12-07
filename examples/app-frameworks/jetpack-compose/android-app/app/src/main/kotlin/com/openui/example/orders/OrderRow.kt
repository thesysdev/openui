package com.openui.example.orders

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AssistChip
import androidx.compose.material3.ListItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.compose.OpenUIActionPlan
import java.util.Locale

/**
 * One order as a list row: the item, its order ID, its status as a chip and its total. Tapping it
 * runs action, such as @OpenUrl(o.trackingUrl).
 * @param item what was ordered
 * @param orderId the order ID
 * @param status pending, shipped or delivered
 * @param total the total in USD
 * @param action what a tap does
 */
@OpenUIComponent
@Composable
fun OrderRow(
    item: String,
    orderId: String,
    status: OrderStatus,
    total: Double,
    modifier: Modifier = Modifier,
    action: OpenUIActionPlan? = null,
) {
    val tap: () -> Unit = { action?.invoke() }
    ListItem(
        headlineContent = { Text(item) },
        supportingContent = { Text(orderId) },
        trailingContent = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(String.format(Locale.US, "$%,.2f", total))
                AssistChip(onClick = tap, label = { Text(status.name.replaceFirstChar { it.uppercase() }) })
            }
        },
        modifier = modifier.testTag("OrderRow").clickable(enabled = action != null, onClick = tap),
    )
}
