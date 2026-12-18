// In-memory MCP fixture for the restricted session-backed pilot.
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';

export function restrictedSessionMcp({bridge, agentToken}) {
 const server = new McpServer({name:'kolium-create-only-lab',version:'0.1.0'});
 server.registerTool('create_task',{
   description:'Create a task in the Kolium account that authorized this connection. Reuse the request UUID when retrying the same task.',
   inputSchema:z.object({title:z.string().trim().min(1).max(500),request_id:z.string().uuid()}).strict(),
   outputSchema:z.object({taskId:z.string().regex(/^[1-9][0-9]*$/)}).strict(),
 },async ({title,request_id})=>{
   try {
     const {taskId}=await bridge.create({token:agentToken,title,requestId:request_id});
     const result={taskId};
     return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result};
   } catch {
     return {isError:true,content:[{type:'text',text:'Task creation could not be confirmed. Check pilot access and reuse the same request UUID if you retry.'}]};
   }
 });
 return server;
}
