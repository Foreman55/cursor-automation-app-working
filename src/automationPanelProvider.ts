import * as vscode from 'vscode';

export class AutomationPanelProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'cursor-automation-panel';
    private _view?: vscode.WebviewView;

    constructor(
        private readonly _extensionUri: vscode.Uri
    ) {}

    public updateQueueStatus(queueText: string) {
        if (this._view) {
            this._view.webview.postMessage({
                type: 'updateQueueStatus',
                queueText: queueText
            });
        }
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        console.log('🤖 AutomationPanelProvider.resolveWebviewView called!');
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        // Set up message handling
        webviewView.webview.onDidReceiveMessage(
            async (data) => {
                console.log('📨 AutomationPanel received message:', data);
                const now = Date.now();
                switch (data.type) {
                    case 'updateQueueStatus':
                        // This will be handled by the HTML script
                        break;
                    case 'startApp':
                        if (now - (this as any).lastStartAt < 1500) {
                            console.log('⏳ Ignored duplicate start within 1.5s');
                            return;
                        }
                        (this as any).lastStartAt = now;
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
                    case 'testAutoRun':
                        vscode.commands.executeCommand('cursor-automation.testAutoRun');
                        break;
                    case 'testAutoRespond':
                        vscode.commands.executeCommand('cursor-automation.testAutoRespond');
                        break;
                    case 'addProgram':
                        vscode.commands.executeCommand('cursor-automation.addProgram');
                        break;
                    case 'showQueueStatus':
                        vscode.commands.executeCommand('cursor-automation.showQueueStatus');
                        break;
                    case 'clearQueue':
                        vscode.commands.executeCommand('cursor-automation.clearQueue');
                        break;
                    case 'startQueue':
                        vscode.commands.executeCommand('cursor-automation.startQueue');
                        break;
                }
            }
        );

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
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
    
    <button class="button" onclick="sendMessage('sendMessage')">
        💬 Send Custom Message
    </button>
    
    <button class="button" onclick="sendMessage('testAutoRun')">
        🧪 Test Auto-Run
    </button>
    
    <button class="button" onclick="sendMessage('testAutoRespond')">
        🤖 Test Auto-Respond
    </button>
    
    <button class="button secondary" onclick="sendMessage('stopApp')">
        🛑 Stop Automation
    </button>
    
    <hr style="margin: 15px 0; border: none; border-top: 1px solid var(--vscode-widget-border);">
    
    <div class="header">📋 Queue Management</div>
    
    <button class="button" onclick="sendMessage('addProgram')">
        ➕ Add Program to Queue
    </button>
    
    <button class="button" onclick="sendMessage('showQueueStatus')">
        📊 Show Queue Status
    </button>
    
    <button class="button" onclick="sendMessage('startQueue')">
        🚀 Start Queue Automation
    </button>
    
    <button class="button secondary" onclick="sendMessage('clearQueue')">
        🗑️ Clear Queue
    </button>
    
    <div class="status">
        <strong>Status:</strong> Ready<br>
        <strong>Mode:</strong> Auto-run enabled<br>
        <strong>Platform:</strong> darwin<br>
        <strong>Queue:</strong> <span id="queueStatus">0 programs</span>
    </div>
    
    <script>
        const vscode = acquireVsCodeApi();
        
        function sendMessage(type) {
            console.log('📤 Sending message:', type);
            vscode.postMessage({ type: type });
        }
        
        // Handle messages from the extension
        window.addEventListener('message', event => {
            const message = event.data;
            if (message.type === 'updateQueueStatus') {
                const queueStatusElement = document.getElementById('queueStatus');
                if (queueStatusElement) {
                    queueStatusElement.textContent = message.queueText;
                }
            }
        });
        
        console.log('🤖 Automation Panel webview loaded');
    </script>
</body>
</html>`;
    }
}
