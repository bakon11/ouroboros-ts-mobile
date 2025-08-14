import { ChainSyncClient, LocalStateQueryClient, Multiplexer, MiniProtocol  } from "@harmoniclabs/ouroboros-miniprotocols-ts";
import { Cbor, CborArray, CborBytes, CborObj, CborTag, LazyCborArray, LazyCborObj } from "@harmoniclabs/cbor";
import { toHex } from "@harmoniclabs/uint8array-utils";
import { connect } from "net";
import { syncAndAcquire } from './funcs/syncAndAcquire';
import { WebSocketServer, WebSocket } from 'ws';
import { logger } from "./utils/Logger";

console.log("\n\n")
console.log("This is a demo of Harmonic Labs Ouroboros Mini Protocols TS library with WebSocket server running on a mobile phone.")
console.log("You can connect to the WebSocket server from your mobile app using a WebSocket client and receive real-time updates from the Cardano network.");
console.log("You can actually run this directly in your mobile applicaiton if build using technologies like React Native, Ionic, Cordova, or Electron.");
console.log("Paired with Harmonics other librariers like Buildooor and cardano-ledger-ts, you don't have the need for third party wallets anymore to create transactions, wallets and interact with the Cardano blockchain.")
console.log("The future of mobile DECENTRALIZATION IS HERE.");
console.log("\n\n")
export async function connectToNode()
{

    const WEBSOCKET_PORT = 8080;

    // Create WebSocket server
    const wss = new WebSocketServer({ port: WEBSOCKET_PORT });
    
    // Track connected WebSocket clients
    const clients = new Set<WebSocket>();
    
    wss.on('listening', () => {
        console.log(`WebSocket server is listening on ws://localhost:${WEBSOCKET_PORT}`);
    });

    // Handle WebSocket connections
    wss.on('connection', (ws: WebSocket) => {
        console.log('New WebSocket client connected');
      clients.add(ws);
    
      // Handle WebSocket client disconnection
      ws.on('close', () => {
        console.log('WebSocket client disconnected');
        clients.delete(ws);
      });
    
      // Handle WebSocket errors
      ws.on('error', (error: Error) => {
        console.log('WebSocket error:', error);
        console.log("WebSocket Renderer error: ", error.message);
        clients.delete(ws);
      });
    });
    
    // Handle server errors
    wss.on('error', (error: Error) => {
        console.log('WebSocket Renderer error:', error);
    });
      
    // Log when WebSocket server is running
    wss.on('listening', () => {
        console.log(`WebSocket server running on ws://localhost:${WEBSOCKET_PORT}`);
    });    

    // Create N2N client
    const mplexer = new Multiplexer({
        connect: () => {
            console.log(`Attempt connection to preprod-node.play.dev.cardano.org:3001`);
            return connect({
                host: "preprod-node.play.dev.cardano.org",
                port: 3001,
            }) as any;
        },
        protocolType: "node-to-node",
        initialListeners: {
            error: [ console.log ],
            [MiniProtocol.Handshake]: [ payload => console.log(`Received handshake: ` + toHex( payload )) ]
        }
    });
    
    // Handle IPC socket errors
    mplexer.on("error", err => {
        console.log("mplexer error: ", err);
        // process.exit(1);
    });

    // forward data to connected clients on websocket
    /*
    mplexer.on('data', (data: Buffer) => {
        const message = data.toString();
        console.log('Received from IPC:', message);

        // Relay data to all connected WebSocket clients
        clients.forEach((client: WebSocket) => {
            if (client.readyState === WebSocket.OPEN) {
            client.send(message);
            }
        });
    });
    */

    const chainSyncClient = new ChainSyncClient( mplexer );
    const lsqClient = new LocalStateQueryClient( mplexer );
    chainSyncClient.on("error", err => {
        console.log("chainSyncClient error: ", err);
        // process.exit(1);
    });
    lsqClient.on("error", err => {
        console.log("lsqClient error: ", err);
        // process.exit(1);
    });
    let tip = await syncAndAcquire( chainSyncClient, lsqClient, 1 );
    
    chainSyncClient.on("rollForward", rollForward => {
        
        const blockData: Uint8Array = rollForward.toCborBytes ?
        rollForwardBytesToBlockData( rollForward.toCborBytes(), rollForward.data ) : 
        Cbor.encode( rollForward.data ).toBuffer();
        
        tip = rollForward.tip.point;
        
        console.log("tip", tip),
        
        // Relay data to all connected WebSocket clients
        clients.forEach((client: WebSocket) => {
            if (client.readyState === WebSocket.OPEN) {
                client.send(rollForward.toCborBytes());
            }
        });
    });

    chainSyncClient.on("rollBackwards", rollBack => {
        if( !rollBack.point.blockHeader ) return;
        
        tip = rollBack.tip.point;
        const hashStr = toHex( rollBack.point.blockHeader.hash );
        console.log("rollBack", hashStr);
    });

    while( true )
    {
        void await chainSyncClient.requestNext();
    }
}

function rollForwardBytesToBlockData( bytes: Uint8Array, defaultCborObj: CborObj ): Uint8Array
{
    let cbor: CborObj | LazyCborObj
    
    try 
	{
        cbor = Cbor.parse( bytes );
    }
    catch 
	{
        return Cbor.encode( defaultCborObj ).toBuffer();
    }
    
    if(!(
        cbor instanceof CborArray &&
        cbor.array[1] instanceof CborTag && 
        cbor.array[1].data instanceof CborBytes
    ))
    {
        return Cbor.encode( defaultCborObj ).toBuffer();
    }

    cbor = Cbor.parseLazy( cbor.array[1].data.buffer );

    if(!( cbor instanceof LazyCborArray ))
    {
        return Cbor.encode( defaultCborObj ).toBuffer();
    }

    return cbor.array[1];
}

connectToNode()
