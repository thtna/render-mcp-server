#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import axios from "axios";
import { ImmuneSystem } from "./immune-system.js";

const RENDER_API_KEY = process.env.RENDER_API_KEY;

if (!RENDER_API_KEY) {
  console.error("RENDER_API_KEY environment variable is required");
  process.exit(1);
}

const renderClient = axios.create({
  baseURL: "https://api.render.com/v1",
  headers: {
    Authorization: `Bearer ${RENDER_API_KEY}`,
    Accept: "application/json",
  },
});

const immuneSystem = new ImmuneSystem();

const server = new Server(
  {
    name: "render-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define Tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "render_list_services",
        description: "List all services (web apps, static sites, etc.) on Render.",
        inputSchema: {
          type: "object",
          properties: {
            limit: { type: "number", description: "Maximum number of services to return (default 20)" }
          }
        },
      },
      {
        name: "render_get_service",
        description: "Get details for a specific Render service.",
        inputSchema: {
          type: "object",
          properties: {
            serviceId: { type: "string", description: "The unique ID of the service" }
          },
          required: ["serviceId"]
        },
      },
      {
        name: "render_deploy_service",
        description: "Trigger a manual deployment for a service.",
        inputSchema: {
          type: "object",
          properties: {
            serviceId: { type: "string", description: "The unique ID of the service" },
            clearCache: { type: "boolean", description: "Whether to clear the build cache (default false)" }
          },
          required: ["serviceId"]
        },
      },
      {
        name: "render_get_deployment",
        description: "Get details and status of a specific deployment.",
        inputSchema: {
          type: "object",
          properties: {
            serviceId: { type: "string", description: "The service ID" },
            deployId: { type: "string", description: "The deployment ID" }
          },
          required: ["serviceId", "deployId"]
        },
      },
      {
        name: "render_get_immune_status",
        description: "Retrieve the health and self-healing logs of the Render MCP Immune System.",
        inputSchema: { type: "object" },
      },
    ],
  };
});

// Handle Tool Calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "render_list_services": {
        const limit = args?.limit || 20;
        const result = await immuneSystem.resilientExec(
          () => renderClient.get("/services", { params: { limit } }),
          "list_services"
        );
        return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
      }

      case "render_get_service": {
        const serviceId = args?.serviceId as string;
        const result = await immuneSystem.resilientExec(
          () => renderClient.get(`/services/${serviceId}`),
          `get_service_${serviceId}`
        );
        return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
      }

      case "render_deploy_service": {
        const serviceId = args?.serviceId as string;
        const clearCache = args?.clearCache ? "clear" : "do_not_clear";
        const result = await immuneSystem.resilientExec(
          () => renderClient.post(`/services/${serviceId}/deploys`, { clearCache }),
          `deploy_service_${serviceId}`
        );
        return { content: [{ type: "text", text: `Deployment triggered successfully: ${JSON.stringify(result.data, null, 2)}` }] };
      }

      case "render_get_deployment": {
        const { serviceId, deployId } = args as { serviceId: string; deployId: string };
        const result = await immuneSystem.resilientExec(
          () => renderClient.get(`/services/${serviceId}/deploys/${deployId}`),
          `get_deploy_${deployId}`
        );
        return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
      }

      case "render_get_immune_status": {
        return {
          content: [{ type: "text", text: JSON.stringify(immuneSystem.getStatus(), null, 2) }],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error: any) {
    return {
      content: [
        {
          type: "text",
          text: `Error: ${error.message}${error.response ? ` (${error.response.status}: ${JSON.stringify(error.response.data)})` : ""}`,
        },
      ],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.log("Render MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});
