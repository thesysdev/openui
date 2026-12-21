/**
 * The tools the model may call with `Query(...)`, described for the prompt. They are defined here,
 * on the backend, as in a web app: the app's exported library has no tools of its own.
 *
 * The app answers the calls: `appTools` in Orders.swift runs `get_orders` when the UI the model
 * wrote is drawn. Keep the name, the arguments and the result's fields the same in both places.
 */
import type { ToolSpec } from "@openuidev/lang-core";

export const tools: ToolSpec[] = [
  {
    name: "get_orders",
    description: "The user's orders, newest first.",
    inputSchema: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["pending", "shipped", "delivered"],
          description: "only the orders with this status; leave it out for all orders",
        },
      },
    },
    outputSchema: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "the order ID, such as ORD-1042",
          },
          item: {
            type: "string",
            description: "what was ordered",
          },
          total: {
            type: "number",
            description: "the total in USD",
          },
          status: {
            type: "string",
            enum: ["pending", "shipped", "delivered"],
            description: "pending, shipped or delivered",
          },
          placedOn: {
            type: "string",
            description: "the date the order was placed, YYYY-MM-DD",
          },
          trackingUrl: {
            type: "string",
            description: "the carrier's tracking page",
          },
        },
        required: ["id", "item", "total", "status", "placedOn", "trackingUrl"],
      },
    },
  },
];
