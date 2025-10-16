"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = require("vscode");
const child_process_1 = require("child_process");
const util_1 = require("util");
const automationPanelProvider_1 = require("./automationPanelProvider");
const execFileAsync = (0, util_1.promisify)(child_process_1.execFile);
// Global state
let isAutomationRunning = false;
let outputChannel;
let statusBarItem;
let automationTimeout = null;
let autoRunEnabled = false; // add a toggle you can wire to a checkbox later
let isInjecting = false;
let lastMessageHash = '';
let step = 0;
async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
function hash(s) {
    return require('crypto').createHash('sha1').update(s).digest('hex');
}
// OS-level keystroke automation (from our working solution)
async function osPasteAndEnter(text) {
    // Put text on clipboard
    await vscode.env.clipboard.writeText(text);
    await sleep(150);
    if (process.platform === 'darwin') {
        try {
            await execFileAsync('/usr/bin/osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down']);
            await sleep(60);
            await execFileAsync('/usr/bin/osascript', ['-e', 'tell application "System Events" to key code 36']); // Enter
        }
        catch (e) {
            throw new Error('macOS blocked keystrokes. Enable Accessibility for Cursor in System Settings → Privacy & Security → Accessibility.');
        }
        return;
    }
    if (process.platform === 'win32') {
        const ps = 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait("^{v}{ENTER}")';
        await execFileAsync('powershell', ['-NoProfile', '-Command', ps]);
        return;
    }
    // Linux
    await execFileAsync('/bin/bash', ['-lc', 'xdotool key ctrl+v key Return'], { env: process.env });
}
// De-duplicate injections and serialize steps
async function sendMessageToAI(message) {
    if (isInjecting) {
        outputChannel.appendLine('⏸️ Injection in progress, skipping.');
        return false;
    }
    const h = hash(message);
    if (h === lastMessageHash) {
        outputChannel.appendLine('⛔ Same message detected, not re-injecting.');
        return false;
    }
    lastMessageHash = h;
    try {
        isInjecting = true;
        outputChannel.appendLine(`📤 Sending: "${message}"`);
        await vscode.commands.executeCommand('workbench.action.focusAuxiliaryBar');
        await sleep(600);
        await vscode.env.clipboard.writeText(message);
        await sleep(200);
        if (process.platform === 'darwin') {
            await execFileAsync('/usr/bin/osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down']);
            await sleep(300);
            await execFileAsync('/usr/bin/osascript', ['-e', 'tell application "System Events" to key code 36']); // Enter
        }
        else if (process.platform === 'win32') {
            const ps = 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait("^{v}{ENTER}")';
            await execFileAsync('powershell', ['-NoProfile', '-Command', ps]);
        }
        else {
            await execFileAsync('/bin/bash', ['-lc', 'xdotool key ctrl+v key Return'], { env: process.env });
        }
        outputChannel.appendLine('✅ Message sent.');
        return true;
    }
    catch (error) {
        outputChannel.appendLine(`❌ Send failed: ${error?.message ?? error}`);
        return false;
    }
    finally {
        isInjecting = false;
    }
}
// Safe auto-click "Run" button (disabled by default to prevent window reload)
async function autoClickRun() {
    if (!autoRunEnabled) {
        outputChannel.appendLine('⏭️ Auto-run is disabled (safe mode).');
        return false;
    }
    try {
        outputChannel.appendLine('🔍 Looking for a Run button (GUI scripting)…');
        await vscode.commands.executeCommand('workbench.action.focusAuxiliaryBar');
        await sleep(400);
        if (process.platform === 'darwin') {
            const script = `
                tell application "System Events"
                    tell application process "Cursor"
                        set frontmost to true
                        try
                            click (first button whose title is "Run" or description is "Run") of window 1
                        end try
                    end tell
                end tell`;
            await execFileAsync('/usr/bin/osascript', ['-e', script]);
            outputChannel.appendLine('✅ Attempted GUI click on "Run".');
            return true;
        }
        // TODO: add Win/Linux UIA/xdo automation here if you really want auto-run
        outputChannel.appendLine('ℹ️ Auto-run click not implemented on this OS.');
        return false;
    }
    catch (err) {
        outputChannel.appendLine(`⚠️ Auto-run click failed: ${err?.message ?? err}`);
        return false;
    }
}
// Make the automation polite (no self-interrupt) - with step reset
async function startAutomationApp() {
    if (isAutomationRunning) {
        outputChannel.appendLine('⚠️ Already running');
        return;
    }
    isAutomationRunning = true;
    step = 0; // <— ensure a fresh run
    try {
        const steps = [
            `Create a simple Flask app with "/" and "/api/status" and requirements.txt. Return just the files.`,
            `Enhance: add template, CSS, a form with validation, and SQLite model.`,
            `Add pytest unit + integration tests and a runner script.`
        ];
        while (step < steps.length) {
            const ok = await sendMessageToAI(steps[step]);
            if (!ok)
                break;
            outputChannel.appendLine(`⏳ Waiting for AI to finish step ${step + 1}…`);
            await sleep(8000); // conservative; avoids trampling your previous run
            // optionally try autoClickRun(); (disabled by default)
            step++;
        }
        outputChannel.appendLine('✅ Automation sequence finished.');
    }
    finally {
        isAutomationRunning = false;
    }
}
// Stop automation
async function stopAutomationApp() {
    if (!isAutomationRunning) {
        outputChannel.appendLine('⚠️ No automation is currently running');
        vscode.window.showWarningMessage('No automation is currently running!');
        return;
    }
    isAutomationRunning = false;
    if (automationTimeout) {
        clearTimeout(automationTimeout);
        automationTimeout = null;
    }
    statusBarItem.text = "$(robot) Cursor Automation";
    statusBarItem.command = 'cursor-automation.startApp';
    statusBarItem.tooltip = "Click to start automation";
    outputChannel.appendLine('🛑 Automation stopped by user');
    vscode.window.showInformationMessage('Automation stopped successfully');
}
// Test function for debugging
async function testChatPanelDirectPaste() {
    try {
        outputChannel.appendLine('🧪 Testing direct paste to chat panel...');
        // Focus auxiliary bar directly (this keeps the right panel open)
        await vscode.commands.executeCommand('workbench.action.focusAuxiliaryBar');
        await sleep(800);
        // Test message
        const testMessage = 'Hello from automation test!';
        await osPasteAndEnter(testMessage);
        outputChannel.appendLine('✅ Test message sent successfully!');
        vscode.window.showInformationMessage('Test message sent to chat panel!');
    }
    catch (error) {
        outputChannel.appendLine(`❌ Test failed: ${error.message}`);
        vscode.window.showErrorMessage(`Test failed: ${error.message}`);
    }
}
// Native paste and enter function
async function nativePasteEnter() {
    try {
        outputChannel.appendLine('📋 Testing native paste and enter...');
        // Get text from clipboard or use a test message
        const testMessage = 'This is a test message from the automation extension.';
        // Focus auxiliary bar
        await vscode.commands.executeCommand('workbench.action.focusAuxiliaryBar');
        await sleep(600);
        // Use our working paste and enter function
        await osPasteAndEnter(testMessage);
        outputChannel.appendLine('✅ Native paste and enter completed!');
        vscode.window.showInformationMessage('Message sent successfully!');
    }
    catch (error) {
        outputChannel.appendLine(`❌ Native paste failed: ${error.message}`);
        vscode.window.showErrorMessage(`Native paste failed: ${error.message}`);
    }
}
// Send a custom message to AI
async function sendCustomMessage() {
    const message = await vscode.window.showInputBox({
        prompt: 'Enter message to send to AI',
        placeHolder: 'Type your message here...'
    });
    if (message) {
        await sendMessageToAI(message);
    }
}
// Run a specific scenario
async function runScenario() {
    if (isAutomationRunning) {
        outputChannel.appendLine('⚠️ Automation is already running');
        vscode.window.showWarningMessage('Automation is already running!');
        return;
    }
    outputChannel.appendLine('🚀 Starting scenario...');
    await startAutomationApp();
}
function activate(context) {
    console.log('🤖 Cursor Automation App is now active!');
    // Create output channel
    outputChannel = vscode.window.createOutputChannel('Cursor Automation');
    outputChannel.appendLine('🤖 Cursor Automation App activated');
    // Create status bar item
    statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    statusBarItem.command = 'cursor-automation.startApp';
    statusBarItem.text = "$(robot) Cursor Automation";
    statusBarItem.tooltip = "Click to start automation";
    statusBarItem.show();
    // Register the automation panel provider
    console.log('🤖 Creating automation panel provider...');
    const automationPanelProvider = new automationPanelProvider_1.AutomationPanelProvider(context.extensionUri);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(automationPanelProvider_1.AutomationPanelProvider.viewType, automationPanelProvider));
    // Register commands
    const startAppCommand = vscode.commands.registerCommand('cursor-automation.startApp', startAutomationApp);
    const stopAppCommand = vscode.commands.registerCommand('cursor-automation.stopApp', stopAutomationApp);
    const sendMessageCommand = vscode.commands.registerCommand('cursor-automation.sendMessage', sendCustomMessage);
    const runScenarioCommand = vscode.commands.registerCommand('cursor-automation.runScenario', runScenario);
    const nativePasteEnterCommand = vscode.commands.registerCommand('cursor-automation.nativePasteEnter', nativePasteEnter);
    // Add all commands to subscriptions
    context.subscriptions.push(startAppCommand, stopAppCommand, sendMessageCommand, runScenarioCommand, nativePasteEnterCommand);
    outputChannel.appendLine('✅ All commands registered successfully');
}
function deactivate() {
    if (automationTimeout) {
        clearTimeout(automationTimeout);
    }
    outputChannel.appendLine('Cursor Automation App deactivated');
}
//# sourceMappingURL=extension.js.map