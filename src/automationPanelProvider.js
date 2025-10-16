"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AutomationPanelProvider = void 0;
const vscode = require("vscode");
class AutomationPanelProvider {
    constructor(_extensionUri) {
        this._extensionUri = _extensionUri;
    }
    resolveWebviewView(webviewView, context, _token) {
        console.log('🤖 AutomationPanelProvider.resolveWebviewView called!');
        this._view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };
        // Set up message handling
        webviewView.webview.onDidReceiveMessage(async (data) => {
            console.log('📨 AutomationPanel received message:', data);
            const now = Date.now();
            switch (data.type) {
                case 'startApp':
                    if (now - this.lastStartAt < 1500) {
                        console.log('⏳ Ignored duplicate start within 1.5s');
                        return;
                    }
                    this.lastStartAt = now;
                    vscode.commands.executeCommand('cursor-automation.startApp');
                    break;
                case 'stopApp':
                    vscode.commands.executeCommand('cursor-automation.stopApp');
                    break;
                case 'sendMessage':
                    vscode.commands.executeCommand('cursor-automation.sendMessage');
                    break;
                case 'runScenario':
                    vscode.commands.executeCommand('cursor-automation.runScenario');
                    break;
                case 'nativePasteEnter':
                    vscode.commands.executeCommand('cursor-automation.nativePasteEnter');
                    break;
            }
        });
        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);
    }
    _getHtmlForWebview(webview) {
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
    <title>Cursor Automation</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            font-size: var(--vscode-font-size);
            font-weight: var(--vscode-font-weight);
            color: var(--vscode-foreground);
            background-color: var(--vscode-editor-background);
            padding: 10px;
        }
        .button {
            background-color: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            padding: 8px 12px;
            margin: 4px 0;
            border-radius: 4px;
            cursor: pointer;
            width: 100%;
            text-align: left;
        }
        .button:hover {
            background-color: var(--vscode-button-hoverBackground);
        }
        .button.secondary {
            background-color: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }
        .button.secondary:hover {
            background-color: var(--vscode-button-secondaryHoverBackground);
        }
        .status {
            margin-top: 10px;
            padding: 8px;
            background-color: var(--vscode-input-background);
            border: 1px solid var(--vscode-input-border);
            border-radius: 4px;
            font-size: 12px;
        }
        .header {
            font-weight: bold;
            margin-bottom: 15px;
            color: #007ACC;
            text-align: center;
        }
    </style>
</head>
<body>
    <div class="header">🤖 Cursor Automation</div>
    
    <button class="button primary" onclick="sendMessage('startApp')">
        🚀 Start Automation App
    </button>
    
    <button class="button secondary" onclick="sendMessage('stopApp')">
        🛑 Stop Automation
    </button>
    
    <button class="button" onclick="sendMessage('runScenario')">
        🎯 Run Scenario
    </button>
    
    <button class="button" onclick="sendMessage('sendMessage')">
        💬 Send Custom Message
    </button>
    
    <button class="button" onclick="sendMessage('nativePasteEnter')">
        📋 Test Native Paste
    </button>
    
    <div class="status">
        <strong>Status:</strong> Ready<br>
        <strong>Mode:</strong> Safe (auto-run disabled)<br>
        <strong>Platform:</strong> ${process.platform}
    </div>
    
    <script>
        const vscode = acquireVsCodeApi();
        
        function sendMessage(type) {
            console.log('📤 Sending message:', type);
            vscode.postMessage({ type: type });
        }
        
        console.log('🤖 Automation Panel webview loaded');
    </script>
</body>
</html>`;
    }
}
exports.AutomationPanelProvider = AutomationPanelProvider;
AutomationPanelProvider.viewType = 'cursor-automation-panel';
//# sourceMappingURL=automationPanelProvider.js.map