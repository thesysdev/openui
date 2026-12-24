"""Server utilities for OpenUI Cloud: artifacts, conversations, frontend tokens, live dashboards
and Autofix. The Python twin of `@openuidev/server`, released at the same version."""

from .artifacts.dashboards import AsyncDashboard, Dashboard
from .artifacts.dashboards.dashboard_tools import (
    AsyncDashboardStreamTool,
    AsyncDashboardTool,
    DashboardStreamTool,
    DashboardTool,
)
from .artifacts.types import Artifact, ArtifactKind, ArtifactShare, ShareAccess
from .autofix.create_autofix import AsyncAutofix, Autofix
from .autofix.stream import AsyncAutofixStream, AutofixStream
from .autofix.types import AutofixDiagnostic, AutofixError, AutofixResult
from .client import AsyncOpenUIClient, OpenUIClient
from .conversations.types import (
    Conversation,
    ConversationItem,
    ConversationItemInput,
    ConversationItemStatus,
    LangGraphHistoryMessage,
)
from .core.cloud_config import PromptOptions, generate_system_prompt
from .core.errors import OpenUIApiError
from .core.prompt import SystemPromptOptions, ToolAnnotations, ToolSpec
from .core.resource import Page
from .frontend_token import FrontendToken
from .interpreter.mcp import McpClient, McpConfig
from .interpreter.types import DataTool, ExecutionContext, InterpreterRequest, ToolExecutionError
from .openai.autofix import AsyncChatAutofix, ChatAutofix
from .search import (
    AsyncSearch,
    AsyncSearchTool,
    ImageSearchResult,
    Search,
    SearchResponse,
    SearchTool,
    WebSearchResult,
)

__all__ = [
    "Artifact",
    "ArtifactKind",
    "ArtifactShare",
    "AsyncAutofix",
    "AsyncAutofixStream",
    "AsyncChatAutofix",
    "AsyncDashboard",
    "AsyncDashboardStreamTool",
    "AsyncDashboardTool",
    "AsyncOpenUIClient",
    "AsyncSearch",
    "AsyncSearchTool",
    "Autofix",
    "AutofixDiagnostic",
    "AutofixError",
    "AutofixResult",
    "AutofixStream",
    "ChatAutofix",
    "Conversation",
    "ConversationItem",
    "ConversationItemInput",
    "ConversationItemStatus",
    "Dashboard",
    "DashboardStreamTool",
    "DashboardTool",
    "DataTool",
    "ExecutionContext",
    "FrontendToken",
    "ImageSearchResult",
    "InterpreterRequest",
    "LangGraphHistoryMessage",
    "McpClient",
    "McpConfig",
    "OpenUIApiError",
    "OpenUIClient",
    "Page",
    "PromptOptions",
    "Search",
    "SearchResponse",
    "SearchTool",
    "ShareAccess",
    "SystemPromptOptions",
    "ToolAnnotations",
    "ToolExecutionError",
    "ToolSpec",
    "WebSearchResult",
    "generate_system_prompt",
]
