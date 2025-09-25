<!-- Use this file to provide workspace-specific custom instructions to Copilot. For more details, visit https://code.visualstudio.com/docs/copilot/copilot-customization#_use-a-githubcopilotinstructionsmd-file -->

This is a VS Code extension project that exposes the "Rename Symbol" function to AI coding assistants like GitHub Copilot. The extension provides programmatic access to VS Code's built-in rename symbol functionality.

## Project Structure
- `src/extension.ts` - Main extension entry point
- `package.json` - Extension manifest with commands and contributions
- Extension exposes rename symbol functionality through commands that AI assistants can invoke

## Development Guidelines
- Use VS Code Extension API for symbol renaming
- Follow VS Code extension development best practices  
- Ensure proper error handling for rename operations
- Test with various programming languages and symbol types