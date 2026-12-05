# M1.5 Network Transport Research

Date: 2026-12-04

## Scope

Compare PeerJS/WebRTC and Cloudflare Durable Objects for private four-player CUBE rooms before selecting a network adapter. The game simulation remains `CubeCompetition`; transports carry commands, snapshots, and movement updates without containing game rules.

## PeerJS / WebRTC

- PeerJS uses a signaling service to discover peers and establish connections. Its default PeerJS Cloud server provides signaling for free; after setup, WebRTC data travels directly between browsers except when a TURN relay is required.
- PeerJS peer IDs are for brokering connections, not identity. The host must authenticate room membership and derive the contestant seat from the accepted connection/session token.
- A host browser can be the sole authority: only it applies intents to `CubeCompetition`, creates AI fallbacks, and broadcasts committed snapshots. PeerJS does not provide server-side command validation or authoritative state.
- If the host browser disconnects, the authoritative process is lost. M1.5 should document that limitation rather than imply automatic host migration.
- Some symmetric NAT combinations cannot connect directly; PeerJS recommends TURN for those cases. TURN is separate infrastructure and may have operating cost. A free signaling service does not establish cross-network reliability by itself.

## Cloudflare Durable Objects

- A Durable Object provides a named, single coordination point with colocated durable storage and strong consistency, which can host authoritative room logic independently of a player browser.
- Durable Objects can accept WebSockets and coordinate room clients. Hibernation can reduce idle duration charges, but in-memory state must be restored when the object wakes.
- The current pricing documentation lists a Free plan with SQLite-backed Durable Objects and usage quotas. Usage above included quotas or a Paid plan can incur charges. Even a free deployment is an external hosted service and needs explicit approval under this project’s constraints.
- This option offers stronger authority and host-disconnection behavior, at the cost of a Worker deployment, bindings/migrations, persistence decisions, operational monitoring, and a new external runtime.

## Preliminary recommendation

For the first M1.5 network adapter, PeerJS is the smaller fit for the requested **host-authoritative** model: the room creator runs the already-pure simulation, guests send intents, and clients render only host snapshots. The session protocol must remain transport-independent so a managed authority can replace this adapter later.

This recommendation is conditional on approval to use PeerJS Cloud signaling. No TURN service, Cloudflare Worker, or other external backend has been provisioned. Before claiming Internet multiplayer reliability, test different devices and networks and document any TURN requirement. A room-code invitation is a discovery secret only; host-side tokens and seat checks remain required.

## Primary sources

- PeerJS FAQ: https://peerjs.com/client/faq
- PeerJS Peer API: https://peerjs.com/client/api/peer
- PeerJS DataConnection API: https://peerjs.com/client/api/data-connection
- Cloudflare Durable Objects concepts: https://developers.cloudflare.com/durable-objects/concepts/what-are-durable-objects/
- Cloudflare Durable Objects WebSockets: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- MDN WebRTC connectivity: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity
- MDN RTCDataChannel: https://developer.mozilla.org/en-US/docs/Web/API/RTCDataChannel
