# Rename Symbol Copilot

A VS Code extension that exposes advanced "Rename Symbol" functionality to AI
coding assistants like GitHub Copilot. This extension provides a natural,
AI-friendly API for symbol renaming that prioritizes contextual identification
over precise coordinates.

## 🚀 Recent Updates

**Version 0.0.2 - Major Improvements Based on User Feedback:**

- **Fixed False Positive Detection**: Resolved critical issues where symbols
  were incorrectly found in unrelated code
- **Improved Pattern Matching**: More precise regex patterns for different
  symbol types with proper escaping
- **Enhanced Error Messages**: Better feedback for regex pattern issues with
  helpful suggestions
- **Smarter Disambiguation**: Better filtering by symbol type and context,
  eliminating duplicate matches
- **Regex Capture Group Validation**: Better validation and error messages for
  multiple capture groups
- **Fuzzy Symbol Matching**: Intelligent suggestions for typos (e.g., `DemoClss`
  → `DemoClass`)
- **Line Range Support**: Use `lineRange: [start, end]` instead of exact line
  numbers for flexibility
- **JSON Escaping Guidance**: Clear documentation and error messages for regex
  escaping issues
- **Preview Mode**: Add `showPreview: true` to see changes before applying them

## Features

This extension provides two main language model tools designed specifically for
AI assistants:

### 1. Contextual Symbol Rename

- **Tool Name**: `rename_symbol_contextual`
- **Reference Name**: `#rename_contextual`
- **Description**: Renames symbols using natural language identification
- **Key Features**:
  - Natural language symbol identification (no coordinates needed)
  - Smart symbol type detection and filtering
  - Fuzzy matching with typo suggestions
  - Context-aware disambiguation
  - Check-only mode for validation
  - Preview mode to see changes before applying

### 2. Regex-Based Symbol Rename

- **Tool Name**: `rename_symbol_regex`
- **Reference Name**: `#rename_regex`
- **Description**: Renames symbols using regex patterns with flexible
  positioning
- **Key Features**:
  - Flexible line range support (`lineRange: [start, end]`)
  - Precise regex pattern matching
  - Enhanced JSON escaping guidance
  - Multiple capture group validation
  - Check-only mode for validation
  - Preview mode to see changes before applying

## Usage Examples

### Contextual Approach (Recommended for AI)

```json
{
    "filePath": "src/demo.ts",
    "symbolName": "DemoClass",
    "newName": "ExampleClass",
    "symbolType": "class"
}
```

### Regex Approach (For Precise Control)

```json
{
    "filePath": "src/demo.ts",
    "lineRange": [10, 15],
    "findRegex": "class (DemoClass)",
    "newName": "ExampleClass"
}
```

### Preview Mode

```json
{
    "filePath": "src/demo.ts",
    "symbolName": "DemoClass",
    "newName": "ExampleClass",
    "showPreview": true
}
```

### Check Only Mode

```json
{
    "filePath": "src/demo.ts",
    "symbolName": "DemoClass",
    "checkOnly": true
}
```

## API Reference

## API Reference

### Contextual Rename Tool

**Tool ID**: `rename_symbol_contextual`

#### Parameters

| Parameter       | Type      | Required     | Description                                                   | Default |
| --------------- | --------- | ------------ | ------------------------------------------------------------- | ------- |
| `filePath`      | `string`  | Optional*    | Absolute or workspace-relative path to the file               |         |
| `contentRef`    | `string`  | Optional*    | VS Code URI reference (alternative to filePath)               |         |
| `symbolName`    | `string`  | **Required** | Name of the symbol to rename                                  |         |
| `newName`       | `string`  | **Required** | New name for the symbol                                       |         |
| `symbolType`    | `string`  | Optional     | Type hint: `class`, `interface`, `function`, `variable`, etc. |         |
| `contextLine`   | `number`  | Optional     | Line number for disambiguation (1-based)                      |         |
| `characterHint` | `number`  | Optional     | Character position hint for disambiguation                    |         |
| `checkOnly`     | `boolean` | Optional     | Only check if symbol can be renamed                           | `false` |
| `showPreview`   | `boolean` | Optional     | Preview changes without applying them                         | `false` |

*Either `filePath` or `contentRef` is required

### Regex Rename Tool

**Tool ID**: `rename_symbol_regex`

#### Parameters

| Parameter     | Type               | Required     | Description                                                  | Default |
| ------------- | ------------------ | ------------ | ------------------------------------------------------------ | ------- |
| `filePath`    | `string`           | Optional*    | Absolute or workspace-relative path to the file              |         |
| `contentRef`  | `string`           | Optional*    | VS Code URI reference (alternative to filePath)              |         |
| `lineNumber`  | `number`           | Optional**   | Specific line to search (1-based)                            |         |
| `lineRange`   | `[number, number]` | Optional**   | Range of lines to search `[start, end]` (1-based, inclusive) |         |
| `findRegex`   | `string`           | **Required** | Regex with exactly one capture group                         |         |
| `newName`     | `string`           | **Required** | New name for the captured symbol                             |         |
| `checkOnly`   | `boolean`          | Optional     | Only check if symbol can be renamed                          | `false` |
| `showPreview` | `boolean`          | Optional     | Preview changes without applying them                        | `false` |

*Either `filePath` or `contentRef` is required\
**Either `lineNumber` or `lineRange` is required

### 🔧 Regex Pattern Guidelines

**JSON Escaping Rules:**

- Use **single backslash** for regex special characters: `\\(`, `\\)`, `\\.`,
  `\\+`
- **Don't double-escape**: Use `\\(` not `\\\\(` in JSON
- **Simple patterns work best**: `(symbolName)` for basic matching

**Pattern Examples:**

```json
{
    "findRegex": "(myFunction)", // Simple symbol capture
    "lineNumber": 42 // Exact line number
}
```

```json
{
    "findRegex": "function\\s+(myFunc)\\(", // Function declaration
    "lineRange": [40, 50] // Search range when unsure of exact line
}
```

```json
{
    "findRegex": "class\\s+(MyClass)\\b", // Class definition
    "lineRange": [1, 20] // Search in file header
}
```

```json
{
    "findRegex": "const\\s+(myVar)\\s*=", // Variable declaration
    "lineNumber": 15 // Exact position
}
```

**Common Mistakes:**

- ❌ `"function\\\\(computeSum\\\\)\\\\("` (double-escaped)
- ✅ `"function\\(computeSum\\)\\("` (correctly escaped)
- ❌ `"(handle)(Data)"` (multiple capture groups)
- ✅ `"handle(Data)"` (single capture group)

## Response Format

Both tools return a structured JSON response:

```typescript
interface RenameResult {
    success: boolean;
    message?: string;
    filesChanged?: number;
    locationsChanged?: number;
    symbolInfo?: {
        name: string;
        type: string;
        range: {
            startLine: number;
            endLine: number;
            startCharacter: number;
            endCharacter: number;
        };
    };
    preview?: {
        changes: Array<{
            file: string;
            edits: Array<{
                range: {
                    startLine: number;
                    endLine: number;
                    startCharacter: number;
                    endCharacter: number;
                };
                oldText: string;
                newText: string;
            }>;
        }>;
        totalChanges: number;
    };
    error?: {
        code: string;
        message: string;
        suggestions?: Array<{
            type: "ALTERNATIVE_MATCH";
            description: string;
            symbolName?: string;
            position?: { line: number; character: number };
            context?: string;
        }>;
    };
}
```

## Enhanced Error Handling

The extension provides rich error messages and suggestions to help AI assistants
recover from common issues:

- **Symbol Not Found**: Suggests similar symbol names when typos are detected
  using fuzzy matching
- **Multiple Matches**: Lists all matching symbols with positions for
  disambiguation
- **Invalid Regex**: Clear error messages for regex syntax issues with escaping
  guidance
- **Position Out of Bounds**: Helpful boundary information
- **Language Server Errors**: Actionable error messages with recovery
  suggestions

### Error Codes

The extension provides detailed error messages with actionable suggestions:

- **SYMBOL_NOT_FOUND**: Symbol not found, with fuzzy match suggestions
- **MULTIPLE_MATCHES**: Multiple symbols found, with disambiguation options
- **INVALID_REGEX**: Regex pattern errors with escaping guidance
- **INVALID_POSITION**: Line number/range validation errors
- **SYMBOL_NOT_RENAMEABLE**: Symbol cannot be renamed by language server
- **FILE_NOT_FOUND**: File path resolution errors
- **MULTIPLE_CAPTURE_GROUPS**: Regex has more than one capture group

## Design Philosophy

This extension was built with AI assistants in mind:

1. **Natural Language First**: Prefer contextual symbol identification over
   coordinate-based positioning
2. **Rich Error Recovery**: Comprehensive error messages with actionable
   suggestions
3. **Smart Disambiguation**: Multiple strategies to resolve ambiguous symbol
   references
4. **Flexible Input Formats**: Support for various file reference methods

## Installation

1. Install from VS Code Extensions Marketplace (coming soon)
2. Or install from VSIX package
3. Restart VS Code to activate the extension

The extension will automatically register the language model tools for use by AI
assistants.

## Requirements

- VS Code 1.104.0 or higher
- Language Model Tools API support
- A language server that supports the rename symbol functionality for the target
  language

## Advanced Usage Examples

### Basic Symbol Rename

```json
{
    "symbolName": "oldFunctionName",
    "newName": "newFunctionName",
    "filePath": "/path/to/file.ts"
}
```

### Contextual Rename (Recommended)

```json
{
    "filePath": "/src/user.ts",
    "symbolName": "TestClass",
    "newName": "UserManager"
}
```

### With Disambiguation

```json
{
    "symbolName": "UserData",
    "symbolType": "class",
    "newName": "AccountData",
    "filePath": "/path/to/file.ts"
}
```

### Using Line Ranges

When you're not sure of the exact line number:

```json
{
    "lineRange": [45, 55],
    "findRegex": "class (MyClass)",
    "filePath": "/path/to/file.ts"
}
```

## Installation & Development

1. Clone the repository
2. Install dependencies: `npm install`

3. Compile: `npm run compile`
4. Test in VS Code Extension Development Host

### Regex-Based Precision Rename

```json
{
    "filePath": "/src/models.ts",
    "lineNumber": 42,
    "findRegex": "public (processRequest)\\(.*\\):",
    "newName": "handleApiCall"
}
```

## Contributing

Contributions are welcome! Please feel free to submit issues and enhancement
requests.

## License

MIT License - see LICENSE file for details.

### Check-Only Mode

```json
{
    "filePath": "/src/utils.ts",
    "symbolName": "formatDate",
    "checkOnly": true
}
```

## Design Philosophy

This extension is designed with **AI-first principles**:

1. **Natural Language Over Coordinates**: AI assistants think in terms of
   "rename TestClass" rather than "rename symbol at line 42, character 15"
2. **Rich Error Recovery**: Detailed error messages help AI assistants
   auto-correct and provide better user feedback
3. **Multiple Targeting Methods**: Contextual identification for common cases,
   regex for complex disambiguation
4. **Flexible Resource Handling**: Supports both intuitive file paths and
   precise VS Code content references

## Extension Settings

This extension does not add any VS Code settings.

## Known Issues

- The extension relies on language servers providing rename functionality
- Some symbols may not be renameable depending on the language and context
- Network-based language servers may have slower response times

## Release Notes

### 0.0.1

Initial release of Rename Symbol Copilot extension:

- Added `renameAtCursor` command for renaming symbols at the current cursor
  position
- Added `renameAtPosition` command for renaming symbols at specific coordinates
- Added `canRename` command for checking if a symbol can be renamed
- Full error handling and user feedback

---

## Following extension guidelines

Ensure that you've read through the extensions guidelines and follow the best
practices for creating your extension.

- [Extension Guidelines](https://code.visualstudio.com/api/references/extension-guidelines)

## Working with Markdown

You can author your README using Visual Studio Code. Here are some useful editor
keyboard shortcuts:

- Split the editor (`Cmd+\` on macOS or `Ctrl+\` on Windows and Linux).
- Toggle preview (`Shift+Cmd+V` on macOS or `Shift+Ctrl+V` on Windows and
  Linux).
- Press `Ctrl+Space` (Windows, Linux, macOS) to see a list of Markdown snippets.

## For more information

- [Visual Studio Code's Markdown Support](http://code.visualstudio.com/docs/languages/markdown)
- [Markdown Syntax Reference](https://help.github.com/articles/markdown-basics/)

**Enjoy!**
