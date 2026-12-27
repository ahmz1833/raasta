// Lets the tests run code in the extension host. Loaded next to Raasta by the tests and never packaged.
const { renameSync, writeFileSync } = require("node:fs");
const http = require("node:http");
const vscode = require("vscode");

exports.activate = (context) => {
  const token = process.env.RAASTA_DRIVER_TOKEN;
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    if (!token || request.headers.authorization !== token) return response.writeHead(403).end();
    try {
      const { source, args } = JSON.parse(body);
      const result = await new Function("vscode", `return (${source})`)(vscode)(vscode, ...args);
      response.end(JSON.stringify(result ?? null));
    } catch (error) {
      response.writeHead(500).end(String(error?.stack ?? error));
    }
  });
  server.listen(0, "127.0.0.1", () => {
    // Renamed, so that the tests never read a file without its content.
    const file = process.env.RAASTA_DRIVER_PORT_FILE;
    writeFileSync(`${file}.new`, String(server.address().port));
    renameSync(`${file}.new`, file);
  });
  context.subscriptions.push({ dispose: () => server.close() });
};
