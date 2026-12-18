// Local lab only; no account UI, OAuth callbacks or token issuance.
import express from 'express';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {restrictedSessionMcp} from './session-mcp-lab.mjs';

export function restrictedSessionHttpLab({resource,bridge}) {
 const url=new URL(resource);
 if(url.protocol!=='https:' || url.hostname!=='127.0.0.1' || url.href!==url.origin+'/mcp') throw new Error('Loopback lab only');
 const app=express();
 app.disable('x-powered-by');
 app.enable('strict routing');
 app.enable('case sensitive routing');
 app.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 app.post('/mcp',(req,res,next)=>{
   if(req.originalUrl!=='/mcp'||req.headers.host!==url.host)return res.status(400).end();
   if(req.headers.origin&&req.headers.origin!==url.origin)return res.status(403).end();
   if(req.headers.cookie)return res.status(400).end();
   const agentToken=/^Bearer (kolium_pilot_[A-Za-z0-9_-]{32,128})$/.exec(req.headers.authorization??'')?.[1];
   if(!bridge.hasActiveLease(agentToken))return res.status(401).set('WWW-Authenticate','Bearer').end();
   if(!req.is('application/json'))return res.status(415).end();
   res.locals.agentToken=agentToken;next();
 },express.json({limit:'32kb',strict:true}),async(req,res)=>{
   const server=restrictedSessionMcp({bridge,agentToken:res.locals.agentToken});
   const transport=new StreamableHTTPServerTransport({enableJsonResponse:true});
   try{
     await server.connect(transport);
     await transport.handleRequest(req,res,req.body);
   }finally{await server.close();}
 });
 app.all('/mcp',(_req,res)=>res.status(405).set('Allow','POST').end());
 app.use((_req,res)=>res.status(404).end());
 app.use((error,_req,res,next)=>{
   if(res.headersSent)return next(error);
   res.status(error.status===413?413:error.status===400?400:503).end();
 });
 return app;
}
