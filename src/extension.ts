import * as vscode from 'vscode';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { AutomationPanelProvider } from './automationPanelProvider';

const execFileAsync = promisify(execFile);

// Global state
let isAutomationRunning = false;
let outputChannel: vscode.OutputChannel;
let statusBarItem: vscode.StatusBarItem;
let automationTimeout: NodeJS.Timeout | null = null;
let autoRunEnabled = true; // add a toggle you can wire to a checkbox later
let isInjecting = false;
let lastMessageHash = '';
let step = 0;

// Queue system
interface ProgramScenario {
    id: string;
    name: string;
    description: string;
    prompt: string;
    estimatedTime: number; // in minutes
    category: string;
}

interface QueueItem {
    scenario: ProgramScenario;
    status: 'pending' | 'running' | 'completed' | 'failed' | 'waiting_for_input';
    startTime?: Date;
    endTime?: Date;
    error?: string;
}

let programQueue: QueueItem[] = [];
let currentQueueIndex = 0;
let completionCheckInterval: NodeJS.Timeout | null = null;
let automationPanelProvider: any = null;

// Predefined program scenarios
const programScenarios: ProgramScenario[] = [
    {
        id: 'flask-web-app',
        name: 'Flask Web Application',
        description: 'Complete Flask web app with routes, templates, and testing',
        prompt: 'Create a complete Flask web application with the following features:\n\n1. A main page with navigation\n2. A contact form with validation\n3. A simple API endpoint\n4. Database integration (SQLite)\n5. Unit tests\n6. Requirements.txt\n7. README with setup instructions\n\nMake it production-ready with proper error handling and security considerations.',
        estimatedTime: 15,
        category: 'Web Development'
    },
    {
        id: 'node-cli-tool',
        name: 'Node.js CLI Tool',
        description: 'Command-line tool with multiple commands and options',
        prompt: 'Create a Node.js CLI tool that can:\n\n1. Read and process JSON files\n2. Generate reports in multiple formats (JSON, CSV, HTML)\n3. Handle command-line arguments with yargs\n4. Include proper error handling and logging\n5. Have a help system\n6. Include unit tests\n7. Be installable via npm\n\nMake it a useful utility that could be used in real projects.',
        estimatedTime: 20,
        category: 'CLI Tools'
    },
    {
        id: 'react-dashboard',
        name: 'React Dashboard',
        description: 'Interactive dashboard with charts and data visualization',
        prompt: 'Create a React dashboard application with:\n\n1. Multiple data visualization charts (using Chart.js or similar)\n2. Responsive design that works on mobile and desktop\n3. Data fetching from a mock API\n4. State management (Context API or Redux)\n5. Dark/light theme toggle\n6. Search and filtering capabilities\n7. Export functionality\n8. Unit tests with Jest\n\nMake it look professional and modern.',
        estimatedTime: 25,
        category: 'Frontend'
    },
    {
        id: 'python-data-analysis',
        name: 'Python Data Analysis',
        description: 'Data analysis script with visualization and reporting',
        prompt: 'Create a Python data analysis script that:\n\n1. Loads data from CSV/JSON files\n2. Performs statistical analysis\n3. Creates multiple types of visualizations\n4. Generates a comprehensive report (HTML/PDF)\n5. Handles missing data and outliers\n6. Includes data validation\n7. Has command-line interface\n8. Unit tests for all functions\n\nUse pandas, matplotlib, seaborn, and other appropriate libraries.',
        estimatedTime: 18,
        category: 'Data Science'
    },
    {
        id: 'express-api',
        name: 'Express.js API',
        description: 'RESTful API with authentication and database',
        prompt: 'Create a complete Express.js REST API with:\n\n1. User authentication (JWT)\n2. CRUD operations for multiple resources\n3. Input validation and sanitization\n4. Rate limiting and security middleware\n5. Database integration (MongoDB or PostgreSQL)\n6. API documentation (Swagger)\n7. Unit and integration tests\n8. Docker configuration\n9. Environment configuration\n\nMake it production-ready with proper error handling.',
        estimatedTime: 30,
        category: 'Backend'
    }
];

async function sleep(ms: number) { 
    return new Promise(resolve => setTimeout(resolve, ms)); 
}

function hash(s: string) { 
    return require('crypto').createHash('sha1').update(s).digest('hex'); 
}

// Queue management functions
function addToQueue(scenario: ProgramScenario) {
    const queueItem: QueueItem = {
        scenario,
        status: 'pending'
    };
    programQueue.push(queueItem);
    outputChannel.appendLine(`📋 Added "${scenario.name}" to queue`);
    updateStatusBar();
}

function clearQueue() {
    programQueue = [];
    currentQueueIndex = 0;
    outputChannel.appendLine('🗑️ Queue cleared');
    updateStatusBar();
}

function getQueueStatus() {
    const pending = programQueue.filter(item => item.status === 'pending').length;
    const running = programQueue.filter(item => item.status === 'running').length;
    const completed = programQueue.filter(item => item.status === 'completed').length;
    const failed = programQueue.filter(item => item.status === 'failed').length;
    const waiting = programQueue.filter(item => item.status === 'waiting_for_input').length;
    
    return { pending, running, completed, failed, waiting, total: programQueue.length };
}

// Completion detection
async function startCompletionMonitoring() {
    if (completionCheckInterval) {
        clearInterval(completionCheckInterval);
    }
    
    completionCheckInterval = setInterval(async () => {
        if (!isAutomationRunning) return;
        
        const currentItem = programQueue[currentQueueIndex];
        if (!currentItem || currentItem.status !== 'running') return;
        
        // Check for completion indicators
        const isComplete = await checkForCompletion();
        if (isComplete) {
            await markCurrentItemComplete();
            await processNextInQueue();
        }
        
        // Check for user input requirements
        const needsInput = await checkForUserInput();
        if (needsInput) {
            await markCurrentItemWaitingForInput();
            await notifyUserInputRequired();
        }
        
        // Check for yes/no questions and auto-respond
        const hasYesNoQuestion = await autoRespondToYesNo();
        if (hasYesNoQuestion) {
            await autoRespondWithYes();
        }
        
    }, 5000); // Check every 5 seconds
}

async function checkForCompletion(): Promise<boolean> {
    // Look for completion indicators in the chat
    // This is a simplified version - you could make it more sophisticated
    try {
        // Check if there are any "Run" buttons visible (indicates code generation is complete)
        const hasRunButtons = await checkForRunButtons();
        if (hasRunButtons) {
            outputChannel.appendLine('✅ Detected completion: Run buttons available');
            return true;
        }
        
        // Check for specific completion phrases
        const completionPhrases = [
            'Here\'s the complete',
            'The application is now ready',
            'You can now run',
            'Installation complete',
            'Setup is complete'
        ];
        
        // This would need to be implemented with actual chat content reading
        // For now, we'll use a timeout-based approach
        return false;
    } catch (error) {
        outputChannel.appendLine(`❌ Error checking completion: ${error}`);
        return false;
    }
}

async function checkForUserInput(): Promise<boolean> {
    // Check for user input requirements
    const inputPhrases = [
        'Enter your',
        'Please provide',
        'Input required',
        'Password:',
        'Continue? (y/n)',
        'Do you want to',
        'Proceed? (y/n)',
        'Install? (y/n)',
        'Continue? (Y/n)',
        'Do you want to continue',
        'Would you like to',
        'Should I proceed'
    ];
    
    // Check for yes/no questions that we can auto-respond to
    const yesNoPhrases = [
        'Continue? (y/n)',
        'Proceed? (y/n)',
        'Install? (y/n)',
        'Continue? (Y/n)',
        'Do you want to continue',
        'Would you like to proceed',
        'Should I proceed'
    ];
    
    // This would need to be implemented with actual chat content reading
    // For now, we'll use a timeout-based approach
    return false;
}

// Auto-respond to yes/no questions
async function autoRespondToYesNo(): Promise<boolean> {
    if (process.platform === 'darwin') {
        try {
            // Use AppleScript to check for yes/no questions in the chat
            const script = `
                tell application "System Events"
                    tell application process "Cursor"
                        try
                            -- Try multiple ways to find the chat text
                            set chatText to ""
                            try
                                set chatText to value of text area 1 of scroll area 1 of group 1 of group 1 of splitter group 1 of window 1
                            on error
                                try
                                    set chatText to value of text area 1 of scroll area 1 of group 1 of group 1 of window 1
                                on error
                                    try
                                        set chatText to value of text area 1 of scroll area 1 of group 1 of window 1
                                    on error
                                        return "false"
                                    end try
                                end try
                            end try
                            
                            -- Check for yes/no patterns
                            if chatText contains "Do you want to continue" or chatText contains "Would you like to proceed" or chatText contains "Should I proceed" or chatText contains "Continue? (y/n)" or chatText contains "Proceed? (y/n)" or chatText contains "Install? (y/n)" or chatText contains "Do you want to" or chatText contains "Would you like to" or chatText contains "Should I" then
                                return "true"
                            else
                                return "false"
                            end if
                        on error
                            return "false"
                        end try
                    end tell
                end tell`;
            
            const result = await execFileAsync('/usr/bin/osascript', ['-e', script]);
            const hasQuestion = result.stdout.trim() === 'true';
            if (hasQuestion) {
                outputChannel.appendLine('🔍 Detected yes/no question in chat');
            }
            return hasQuestion;
        } catch (error) {
            outputChannel.appendLine(`❌ Error checking for yes/no questions: ${error}`);
            return false;
        }
    }
    return false;
}

// Auto-respond with "y" to yes/no questions
async function autoRespondWithYes(): Promise<void> {
    try {
        outputChannel.appendLine('🤖 Auto-responding "y" to yes/no question');
        
        // Focus the chat input first
        await vscode.commands.executeCommand('workbench.action.focusAuxiliaryBar');
        await sleep(500);
        
        // Send "y" and enter
        await osPasteAndEnter('y');
        await sleep(1000); // Wait for response to be processed
        
        outputChannel.appendLine('✅ Auto-response sent successfully');
    } catch (error) {
        outputChannel.appendLine(`❌ Error auto-responding: ${error}`);
    }
}

// Send notification to extension panel
function sendNotificationToPanel(type: 'success' | 'pause' | 'error' | 'complete', message: string) {
    const timestamp = new Date().toLocaleTimeString();
    const notification = `[${timestamp}] ${message}`;
    
    outputChannel.appendLine(`🔔 ${notification}`);
    
    // Update status bar with notification
    if (statusBarItem) {
        const icon = type === 'success' ? '✅' : type === 'pause' ? '⏸️' : type === 'error' ? '❌' : '🎉';
        statusBarItem.text = `${icon} ${message}`;
        statusBarItem.show();
    }
    
    // Show notification in VS Code
    if (type === 'success') {
        vscode.window.showInformationMessage(`✅ ${message}`);
    } else if (type === 'pause') {
        vscode.window.showWarningMessage(`⏸️ ${message}`);
    } else if (type === 'error') {
        vscode.window.showErrorMessage(`❌ ${message}`);
    } else if (type === 'complete') {
        vscode.window.showInformationMessage(`🎉 ${message}`);
    }
}

async function checkForRunButtons(): Promise<boolean> {
    if (process.platform === 'darwin') {
        try {
            const script = `
                tell application "System Events"
                    tell application process "Cursor"
                        try
                            return exists (button whose title is "Run" or description is "Run") of window 1
                        end try
                    end tell
                end tell`;
            const result = await execFileAsync('/usr/bin/osascript', ['-e', script]);
            return result.stdout.trim() === 'true';
        } catch (error) {
            return false;
        }
    }
    return false;
}

async function markCurrentItemComplete() {
    const currentItem = programQueue[currentQueueIndex];
    if (currentItem) {
        currentItem.status = 'completed';
        currentItem.endTime = new Date();
        outputChannel.appendLine(`✅ Completed: ${currentItem.scenario.name}`);
        
        // Send notification to extension panel
        sendNotificationToPanel('success', `Program Complete: ${currentItem.scenario.name}`);
        
        updateStatusBar();
    }
}

async function markCurrentItemWaitingForInput() {
    const currentItem = programQueue[currentQueueIndex];
    if (currentItem) {
        currentItem.status = 'waiting_for_input';
        outputChannel.appendLine(`⏸️ Waiting for user input: ${currentItem.scenario.name}`);
        
        // Send notification to extension panel
        sendNotificationToPanel('pause', `Program Paused: ${currentItem.scenario.name} needs input`);
        
        updateStatusBar();
    }
}

async function notifyUserInputRequired() {
    // Show notification to user
    const currentItem = programQueue[currentQueueIndex];
    if (currentItem) {
        vscode.window.showInformationMessage(
            `🤖 Automation paused: ${currentItem.scenario.name} needs your input. Check the chat panel.`,
            'Continue Automation',
            'Stop Automation'
        ).then(selection => {
            if (selection === 'Continue Automation') {
                // Mark as running again and continue
                currentItem.status = 'running';
                updateStatusBar();
            } else if (selection === 'Stop Automation') {
                stopAutomationApp();
            }
        });
    }
}

async function processNextInQueue() {
    currentQueueIndex++;
    
    if (currentQueueIndex >= programQueue.length) {
        // Queue complete
        outputChannel.appendLine('🎉 All programs in queue completed!');
        
        // Send notification to extension panel
        sendNotificationToPanel('complete', 'Queue Complete: All programs finished!');
        
        stopAutomationApp();
        vscode.window.showInformationMessage('🎉 Automation complete! All programs have been generated.');
        return;
    }
    
    const nextItem = programQueue[currentQueueIndex];
    if (nextItem) {
        outputChannel.appendLine(`🚀 Starting next program: ${nextItem.scenario.name}`);
        nextItem.status = 'running';
        nextItem.startTime = new Date();
        updateStatusBar();
        
        // Send the prompt for the next program
        await sendMessageToAI(nextItem.scenario.prompt);
    }
}

// OS-level keystroke automation (from our working solution)
async function osPasteAndEnter(text: string) {
    // Put text on clipboard
    await vscode.env.clipboard.writeText(text);
    await sleep(150);
    
    if (process.platform === 'darwin') {
        try {
            await execFileAsync('/usr/bin/osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down']);
            await sleep(60);
            await execFileAsync('/usr/bin/osascript', ['-e', 'tell application "System Events" to key code 36']); // Enter
        } catch (e) {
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
async function sendMessageToAI(message: string): Promise<boolean> {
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
        } else if (process.platform === 'win32') {
            const ps = 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait("^{v}{ENTER}")';
            await execFileAsync('powershell', ['-NoProfile', '-Command', ps]);
        } else {
            await execFileAsync('/bin/bash', ['-lc', 'xdotool key ctrl+v key Return'], { env: process.env });
        }

        outputChannel.appendLine('✅ Message sent.');
        return true;
    } catch (error: any) {
        outputChannel.appendLine(`❌ Send failed: ${error?.message ?? error}`);
        return false;
    } finally {
        isInjecting = false;
    }
}

// Safe auto-click "Run" button (disabled by default to prevent window reload)
async function autoClickRun(): Promise<boolean> {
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
    } catch (err: any) {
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
            if (!ok) break;
            outputChannel.appendLine(`⏳ Waiting for AI to finish step ${step+1}…`);
            await sleep(8000); // conservative; avoids trampling your previous run
            // optionally try autoClickRun(); (disabled by default)
            step++;
        }
        outputChannel.appendLine('✅ Automation sequence finished.');
    } finally {
        isAutomationRunning = false;
    }
}

// Update status bar with queue information
function updateStatusBar() {
    if (statusBarItem) {
        const queueStatus = getQueueStatus();
        if (isAutomationRunning) {
            const currentItem = programQueue[currentQueueIndex];
            const currentName = currentItem ? currentItem.scenario.name : 'Starting...';
            statusBarItem.text = `$(play) ${currentName} (${queueStatus.completed}/${queueStatus.total})`;
        } else {
            statusBarItem.text = `$(stop) Queue: ${queueStatus.pending} pending, ${queueStatus.completed} completed`;
        }
        statusBarItem.show();
    }
    
    // Update the automation panel queue status
    updateAutomationPanelQueueStatus();
}

function updateAutomationPanelQueueStatus() {
    const queueStatus = getQueueStatus();
    const queueText = queueStatus.total === 0 ? '0 programs' : `${queueStatus.total} programs (${queueStatus.pending} pending)`;
    
    // Send message to update the panel
    if (automationPanelProvider) {
        automationPanelProvider.updateQueueStatus(queueText);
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
    
    if (completionCheckInterval) {
        clearInterval(completionCheckInterval);
        completionCheckInterval = null;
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
        
    } catch (error: any) {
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
        
    } catch (error: any) {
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

// Add a program to the queue
async function addProgramToQueue() {
    const quickPick = vscode.window.createQuickPick();
    quickPick.placeholder = 'Select a program to add to the queue';
    quickPick.items = programScenarios.map(scenario => ({
        label: scenario.name,
        description: scenario.description,
        detail: `Estimated time: ${scenario.estimatedTime} minutes | Category: ${scenario.category}`,
        scenario
    }));
    
    quickPick.onDidChangeSelection(selection => {
        if (selection[0]) {
            const selectedScenario = (selection[0] as any).scenario;
            addToQueue(selectedScenario);
            quickPick.hide();
        }
    });
    
    quickPick.show();
}

// Show queue status
async function showQueueStatus() {
    const queueStatus = getQueueStatus();
    
    if (queueStatus.total === 0) {
        vscode.window.showInformationMessage('Queue is empty');
        return;
    }
    
    const statusMessage = `Queue Status:
📋 Total: ${queueStatus.total}
⏳ Pending: ${queueStatus.pending}
🏃 Running: ${queueStatus.running}
✅ Completed: ${queueStatus.completed}
❌ Failed: ${queueStatus.failed}
⏸️ Waiting for input: ${queueStatus.waiting}`;
    
    vscode.window.showInformationMessage(statusMessage);
}

// Clear the queue
async function clearQueueCommand() {
    if (programQueue.length === 0) {
        vscode.window.showInformationMessage('Queue is already empty');
        return;
    }
    
    const result = await vscode.window.showWarningMessage(
        `Are you sure you want to clear ${programQueue.length} programs from the queue?`,
        'Yes, Clear Queue',
        'Cancel'
    );
    
    if (result === 'Yes, Clear Queue') {
        clearQueue();
        vscode.window.showInformationMessage('Queue cleared successfully');
    }
}

// Start automation with queue
async function startQueueAutomation() {
    if (programQueue.length === 0) {
        vscode.window.showWarningMessage('Queue is empty! Add some programs first.');
        return;
    }
    
    if (isAutomationRunning) {
        vscode.window.showWarningMessage('Automation is already running!');
        return;
    }
    
    outputChannel.appendLine('🚀 Starting queue automation...');
    currentQueueIndex = 0;
    
    // Start the first program in the queue
    const firstItem = programQueue[currentQueueIndex];
    firstItem.status = 'running';
    firstItem.startTime = new Date();
    
    isAutomationRunning = true;
    updateStatusBar();
    
    // Start completion monitoring
    await startCompletionMonitoring();
    
    // Send the first prompt
    await sendMessageToAI(firstItem.scenario.prompt);
    
    vscode.window.showInformationMessage(`🚀 Started: ${firstItem.scenario.name}`);
}

export function activate(context: vscode.ExtensionContext) {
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
    automationPanelProvider = new AutomationPanelProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(AutomationPanelProvider.viewType, automationPanelProvider)
    );
    
    // Register commands
    const startAppCommand = vscode.commands.registerCommand('cursor-automation.startApp', startAutomationApp);
    const stopAppCommand = vscode.commands.registerCommand('cursor-automation.stopApp', stopAutomationApp);
    const sendMessageCommand = vscode.commands.registerCommand('cursor-automation.sendMessage', sendCustomMessage);
    const runScenarioCommand = vscode.commands.registerCommand('cursor-automation.runScenario', runScenario);
    const nativePasteEnterCommand = vscode.commands.registerCommand('cursor-automation.nativePasteEnter', nativePasteEnter);
    const testAutoRunCommand = vscode.commands.registerCommand('cursor-automation.testAutoRun', testAutoRun);
    const testAutoRespondCommand = vscode.commands.registerCommand('cursor-automation.testAutoRespond', testAutoRespond);
    
    // New queue management commands
    const addProgramCommand = vscode.commands.registerCommand('cursor-automation.addProgram', addProgramToQueue);
    const showQueueStatusCommand = vscode.commands.registerCommand('cursor-automation.showQueueStatus', showQueueStatus);
    const clearQueueCommandHandler = vscode.commands.registerCommand('cursor-automation.clearQueue', clearQueueCommand);
    const startQueueCommand = vscode.commands.registerCommand('cursor-automation.startQueue', startQueueAutomation);
    
    // Add all commands to subscriptions
    context.subscriptions.push(
        startAppCommand,
        stopAppCommand,
        sendMessageCommand,
        runScenarioCommand,
        nativePasteEnterCommand,
        testAutoRunCommand,
        testAutoRespondCommand,
        addProgramCommand,
        showQueueStatusCommand,
        clearQueueCommandHandler,
        startQueueCommand
    );
    
    outputChannel.appendLine('✅ All commands registered successfully');
}

export function deactivate() {
    if (automationTimeout) {
        clearTimeout(automationTimeout);
    }
    outputChannel.appendLine('Cursor Automation App deactivated');
}

// Test auto-run functionality with a program that generates multiple "Run" buttons
async function testAutoRun() {
    if (isAutomationRunning) {
        outputChannel.appendLine('⚠️ Automation is already running');
        vscode.window.showWarningMessage('Automation is already running!');
        return;
    }
    
    outputChannel.appendLine('🧪 Testing auto-run functionality...');
    
    const testMessage = `Create a Python program that demonstrates multiple code blocks that will trigger "Run" buttons:

1. A simple calculator with basic operations
2. A file reader that processes a CSV file
3. A web scraper that fetches data from a website
4. A data visualization script using matplotlib

Each code block should be complete and runnable, so the AI will generate multiple "Run" buttons that we can test the auto-click functionality on.`;

    await sendMessageToAI(testMessage);
    
    // Wait a bit then try to auto-click any "Run" buttons
    outputChannel.appendLine('⏳ Waiting for AI to generate code blocks...');
    await sleep(10000); // Wait 10 seconds for AI to respond
    
    outputChannel.appendLine('🔍 Attempting to auto-click "Run" buttons...');
    await autoClickRun();
    
    outputChannel.appendLine('✅ Auto-run test completed!');
}

// Test auto-respond functionality
async function testAutoRespond() {
    outputChannel.appendLine('🧪 Testing auto-respond functionality...');
    
    const testMessage = `Please ask me a yes/no question like "Do you want to continue?" or "Should I proceed?" so I can test the auto-respond feature.`;

    await sendMessageToAI(testMessage);
    
    outputChannel.appendLine('⏳ Waiting for AI to ask a yes/no question...');
    await sleep(5000); // Wait 5 seconds for AI to respond
    
    outputChannel.appendLine('🔍 Checking for yes/no questions...');
    const hasYesNoQuestion = await autoRespondToYesNo();
    
    if (hasYesNoQuestion) {
        outputChannel.appendLine('✅ Found yes/no question, auto-responding...');
        await autoRespondWithYes();
    } else {
        outputChannel.appendLine('ℹ️ No yes/no question detected');
    }
    
    outputChannel.appendLine('✅ Auto-respond test completed!');
}
