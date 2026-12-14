# PeerJS server for GEAR (Docker)

The collaborative mode of mod_gear uses WebRTC. Browsers find each other through a small signalling
server. By default the public PeerJS cloud is used; a school behind a strict firewall, or one that does not
want ids and IP addresses to leave the network, can run its own with this file.

1. `docker compose up -d` in this folder. The server listens on `127.0.0.1:9000`, path `/gear`.
2. Put a reverse proxy with HTTPS in front of it. WebSocket upgrade must be allowed. nginx:

   ```nginx
   location /gear/ {
       proxy_pass http://127.0.0.1:9000/gear/;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $remote_addr;
       proxy_read_timeout 300s;
   }
   ```

3. In Moodle open *Site administration > Plugins > Activities > GEAR*, switch on collaborative mode, enter
   `https://peer.example.org/gear` as *PeerJS server URL* and press *Test connection*.

Direct connections between browsers on different networks can still need a TURN server (coturn) when both
sides sit behind symmetric NAT; the signalling server does not relay media.
