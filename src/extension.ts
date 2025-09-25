// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

// Interface definitions for tool parameters
interface ContextualRenameParams {
	filePath?: string;
	contentRef?: string;
	symbolName: string;
	symbolType?: 'class' | 'interface' | 'type' | 'enum' | 'function' | 'method' | 'constructor' | 'variable' | 'parameter' | 'property' | 'import' | 'export';
	contextLine?: number;
	characterHint?: number;
	newName: string;
	checkOnly?: boolean;
	showPreview?: boolean;
}

interface RegexRenameParams {
	filePath?: string;
	contentRef?: string;
	lineNumber?: number;
	lineRange?: [number, number];
	findRegex: string;
	newName: string;
	checkOnly?: boolean;
	showPreview?: boolean;
}

// Response interfaces following the improved API specification
interface RenameResult {
	success: boolean;
	message?: string;
	filesChanged?: number;
	locationsChanged?: number;
	error?: RenameError;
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
}

interface RenameError {
	code: 'SYMBOL_NOT_FOUND' | 'SYMBOL_NOT_RENAMEABLE' | 'MULTIPLE_MATCHES' | 'INVALID_POSITION' | 'INVALID_REGEX' | 'NO_MATCH' | 'FILE_NOT_FOUND' | 'LANGUAGE_SERVER_ERROR' | 'INVALID_NAME' | 'MULTIPLE_CAPTURE_GROUPS';
	message: string;
	suggestions?: RenameErrorSuggestion[];
}

interface RenameErrorSuggestion {
	type: 'ALTERNATIVE_MATCH';
	description: string;
	symbolName?: string;
	position?: { line: number; character: number; };
	context?: string;
}

// Utility functions
async function generatePreviewFromWorkspaceEdit(workspaceEdit: vscode.WorkspaceEdit): Promise<RenameResult['preview']> {
	const changes: Array<{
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
	}> = [];

	let totalChanges = 0;

	for (const [uri, edits] of workspaceEdit.entries()) {
		const fileName = uri.fsPath.split('/').pop() || uri.fsPath;
		
		// Read the current document to get the old text
		let document: vscode.TextDocument;
		try {
			document = await vscode.workspace.openTextDocument(uri);
		} catch (error) {
			// If we can't read the document, fall back to showing just the new text
			const fileEdits = edits.map(edit => {
				totalChanges++;
				return {
					range: {
						startLine: edit.range.start.line + 1,
						endLine: edit.range.end.line + 1,
						startCharacter: edit.range.start.character,
						endCharacter: edit.range.end.character
					},
					oldText: '<unable to read current text>',
					newText: edit.newText
				};
			});

			changes.push({
				file: fileName,
				edits: fileEdits
			});
			continue;
		}

		const fileEdits = edits.map(edit => {
			totalChanges++;
			
			// Extract the old text from the current document
			const oldText = document.getText(edit.range);
			
			return {
				range: {
					startLine: edit.range.start.line + 1,
					endLine: edit.range.end.line + 1,
					startCharacter: edit.range.start.character,
					endCharacter: edit.range.end.character
				},
				oldText,
				newText: edit.newText
			};
		});

		changes.push({
			file: fileName,
			edits: fileEdits
		});
	}

	return {
		changes,
		totalChanges
	};
}

function resolveResourceUri(filePath?: string, contentRef?: string): vscode.Uri | null {
	if (contentRef) {
		try {
			return vscode.Uri.parse(contentRef);
		} catch {
			// If contentRef parsing fails, fall back to filePath
		}
	}
	
	if (filePath) {
		// Handle different path formats
		if (filePath.startsWith('/') || filePath.match(/^[A-Za-z]:/)) {
			// Absolute path
			return vscode.Uri.file(filePath);
		} else if (filePath.startsWith('./') || !filePath.includes('/')) {
			// Relative to workspace root
			const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
			if (workspaceFolder) {
				return vscode.Uri.joinPath(workspaceFolder.uri, filePath.replace('./', ''));
			}
		} else {
			// Workspace-relative path
			const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
			if (workspaceFolder) {
				return vscode.Uri.joinPath(workspaceFolder.uri, filePath);
			}
		}
	}
	
	return null;
}

async function findSymbolByName(document: vscode.TextDocument, symbolName: string, symbolType?: string, contextLine?: number, characterHint?: number): Promise<{ position: vscode.Position; range?: vscode.Range; actualSymbolType?: string } | RenameError> {
	const text = document.getText();
	const lines = text.split('\n');
	const matches: Array<{ line: number; character: number; context: string; type: string; matchText: string }> = [];

	// Escape the symbol name for use in regex
	const escapedSymbolName = symbolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

	// More precise pattern matching for different symbol types
	interface PatternInfo {
		regex: RegExp;
		captureGroup: number;
		exclude?: (line: string, match: RegExpExecArray) => boolean;
		customMatch?: () => string;
	}

	const patterns: Record<string, PatternInfo> = {
		class: {
			regex: new RegExp(`\\bclass\\s+(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		interface: {
			regex: new RegExp(`\\binterface\\s+(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		type: {
			regex: new RegExp(`\\btype\\s+(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		enum: {
			regex: new RegExp(`\\benum\\s+(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		function: {
			regex: new RegExp(`\\bfunction\\s+(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		method: {
			// Match method definitions (including access modifiers) and exclude constructor calls
			regex: new RegExp(`(?:^|[^\\w.])(${escapedSymbolName})\\s*\\(`, 'gm'),
			captureGroup: 1,
			exclude: (line: string, match: RegExpExecArray) => {
				// Exclude constructor calls like "new ClassName()" or "instance.method()"
				const beforeMatch = line.substring(0, match.index!);
				return /\bnew\s+\w*$/.test(beforeMatch) || /\w+\.$/.test(beforeMatch);
			}
		},
		constructor: {
			regex: new RegExp(symbolName === 'constructor' ? `\\b(constructor)\\s*\\(` : `\\bnew\\s+(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		variable: {
			// Match variable declarations more precisely
			regex: new RegExp(`\\b(?:const|let|var)\\s+(${escapedSymbolName})\\b(?:\\s*[:=]|\\s*;)`, 'g'),
			captureGroup: 1
		},
		parameter: {
			// Match function parameters
			regex: new RegExp(`\\([^)]*\\b(${escapedSymbolName})\\b[^)]*\\)`, 'g'),
			captureGroup: 1
		},
		property: {
			// Match object properties and class properties
			regex: new RegExp(`(?:^|[^\\w])(${escapedSymbolName})\\s*[:=]`, 'gm'),
			captureGroup: 1
		},
		import: {
			regex: new RegExp(`\\bimport\\s+.*\\b(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		},
		export: {
			regex: new RegExp(`\\bexport\\s+.*\\b(${escapedSymbolName})\\b`, 'g'),
			captureGroup: 1
		}
	};

	// If symbolType is specified, use only that pattern, otherwise check common patterns first
	const patternsToCheck = symbolType && patterns[symbolType as keyof typeof patterns] 
		? { [symbolType]: patterns[symbolType as keyof typeof patterns] }
		: patterns;

	// Search for matches
	for (const [type, patternInfo] of Object.entries(patternsToCheck)) {
		const { regex, captureGroup, exclude, customMatch } = patternInfo;
		regex.lastIndex = 0; // Reset regex
		let match;
		
		while ((match = regex.exec(text)) !== null) {
			// Skip if exclude function says to exclude this match
			if (exclude) {
				const lineIndex = document.positionAt(match.index!).line;
				const lineText = lines[lineIndex];
				if (exclude(lineText, match)) {
					continue;
				}
			}

			// Get the actual symbol text that was matched
			const matchedSymbol = customMatch ? customMatch() : match[captureGroup];
			if (!matchedSymbol || matchedSymbol !== symbolName) {
				continue; // Skip if the captured group doesn't match our target symbol
			}

			// Find the position of the captured symbol within the match
			let symbolIndex: number;
			if (customMatch) {
				symbolIndex = match.index!;
			} else {
				const fullMatch = match[0];
				const symbolInMatch = match[captureGroup];
				symbolIndex = match.index! + fullMatch.indexOf(symbolInMatch);
			}

			const position = document.positionAt(symbolIndex);
			const lineText = lines[position.line];
			
			// Skip if we have a context line and this doesn't match
			if (contextLine !== undefined && position.line !== contextLine - 1) {
				continue;
			}
			
			matches.push({
				line: position.line,
				character: position.character,
				context: lineText.trim(),
				type,
				matchText: matchedSymbol
			});
		}
	}

	// Remove duplicates (same line and character)
	const uniqueMatches = matches.filter((match, index, arr) => 
		arr.findIndex(m => m.line === match.line && m.character === match.character) === index
	);

	// Filter matches if we have a character hint
	let finalMatches = uniqueMatches;
	if (characterHint !== undefined && uniqueMatches.length > 1) {
		const closeMatches = uniqueMatches.filter(m => Math.abs(m.character - characterHint) <= 5);
		if (closeMatches.length > 0) {
			finalMatches = closeMatches;
		}
	}

	// If we have a symbolType specified, prioritize matches of that type
	if (symbolType && finalMatches.length > 1) {
		const typeMatches = finalMatches.filter(m => m.type === symbolType);
		if (typeMatches.length > 0) {
			finalMatches = typeMatches;
		}
	}

	if (finalMatches.length === 0) {
		// Helper function to calculate Levenshtein distance for fuzzy matching
		function levenshteinDistance(a: string, b: string): number {
			const matrix = [];
			for (let i = 0; i <= b.length; i++) {
				matrix[i] = [i];
			}
			for (let j = 0; j <= a.length; j++) {
				matrix[0][j] = j;
			}
			for (let i = 1; i <= b.length; i++) {
				for (let j = 1; j <= a.length; j++) {
					if (b.charAt(i - 1) === a.charAt(j - 1)) {
						matrix[i][j] = matrix[i - 1][j - 1];
					} else {
						matrix[i][j] = Math.min(
							matrix[i - 1][j - 1] + 1,
							matrix[i][j - 1] + 1,
							matrix[i - 1][j] + 1
						);
					}
				}
			}
			return matrix[b.length][a.length];
		}

		// Find similar symbols using multiple strategies
		const candidateSymbols = new Set<string>();
		
		// Strategy 1: Find symbols with similar patterns (original approach)
		const symbolPattern = new RegExp(`\\b\\w*${escapedSymbolName.toLowerCase()}\\w*\\b`, 'gi');
		let suggestionMatch;
		while ((suggestionMatch = symbolPattern.exec(text)) !== null) {
			if (suggestionMatch[0].toLowerCase() !== symbolName.toLowerCase()) {
				candidateSymbols.add(suggestionMatch[0]);
			}
		}

		// Strategy 2: Find all identifiers and calculate similarity
		const identifierPattern = /\b[a-zA-Z_$][a-zA-Z0-9_$]*\b/g;
		let identifierMatch;
		while ((identifierMatch = identifierPattern.exec(text)) !== null) {
			const identifier = identifierMatch[0];
			if (identifier !== symbolName && identifier.length > 2) {
				const distance = levenshteinDistance(symbolName.toLowerCase(), identifier.toLowerCase());
				const maxLength = Math.max(symbolName.length, identifier.length);
				const similarity = 1 - distance / maxLength;
				
				// Include symbols with >70% similarity or max 2 character difference
				if (similarity > 0.7 || distance <= 2) {
					candidateSymbols.add(identifier);
				}
			}
		}

		// Sort suggestions by similarity (closer matches first)
		const suggestions = Array.from(candidateSymbols)
			.map(symbol => ({
				symbol,
				distance: levenshteinDistance(symbolName.toLowerCase(), symbol.toLowerCase()),
				similarity: 1 - levenshteinDistance(symbolName.toLowerCase(), symbol.toLowerCase()) / Math.max(symbolName.length, symbol.length)
			}))
			.sort((a, b) => a.distance - b.distance)
			.slice(0, 3)
			.map(({ symbol }) => ({
				type: 'ALTERNATIVE_MATCH' as const,
				description: `Did you mean '${symbol}'?`,
				symbolName: symbol
			}));

		return {
			code: 'SYMBOL_NOT_FOUND',
			message: `No symbol named '${symbolName}' found in file${symbolType ? ` of type '${symbolType}'` : ''}.${suggestions.length > 0 ? ' Found similar symbols.' : ''}`,
			suggestions
		};
	}

	if (finalMatches.length > 1) {
		return {
			code: 'MULTIPLE_MATCHES',
			message: `Found ${finalMatches.length} symbols named '${symbolName}'${symbolType ? ` of type '${symbolType}'` : ''}. Please specify contextLine for disambiguation.`,
			suggestions: finalMatches.slice(0, 3).map(m => ({
				type: 'ALTERNATIVE_MATCH',
				description: `${symbolName} ${m.type} at line ${m.line + 1}`,
				position: { line: m.line + 1, character: m.character },
				context: m.context
			}))
		};
	}

	const match = finalMatches[0];
	return {
		position: new vscode.Position(match.line, match.character),
		actualSymbolType: match.type
	};
}

// Language Model Tool implementations
class ContextualRenameSymbolTool implements vscode.LanguageModelTool<ContextualRenameParams> {
	async prepareInvocation(
		options: vscode.LanguageModelToolInvocationPrepareOptions<ContextualRenameParams>,
		_token: vscode.CancellationToken
	) {
		const { symbolName, newName, checkOnly, filePath, contentRef } = options.input;
		const fileName = filePath ? filePath.split('/').pop() || filePath : contentRef || 'file';
		
		const confirmationMessages = {
			title: checkOnly ? 'Check Symbol Rename' : 'Rename Symbol (Contextual)',
			message: new vscode.MarkdownString(
				checkOnly 
					? `Check if symbol '${symbolName}' in \`${fileName}\` can be renamed`
					: `Rename symbol '${symbolName}' to '${newName}' in \`${fileName}\``
			),
		};

		return {
			invocationMessage: checkOnly ? `Checking rename capability for ${symbolName}...` : `Renaming ${symbolName} to ${newName}...`,
			confirmationMessages,
		};
	}

	async invoke(
		options: vscode.LanguageModelToolInvocationOptions<ContextualRenameParams>,
		_token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const { symbolName, newName, checkOnly, showPreview, symbolType, contextLine, characterHint, filePath, contentRef } = options.input;

		try {
			const uri = resolveResourceUri(filePath, contentRef);
			if (!uri) {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'FILE_NOT_FOUND',
						message: 'No valid file path or content reference provided.',
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Open the document
			let document: vscode.TextDocument;
			try {
				document = await vscode.workspace.openTextDocument(uri);
			} catch (error) {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'FILE_NOT_FOUND',
						message: `Failed to open file: ${uri.fsPath}. Make sure the file exists and is accessible.`,
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Find the symbol
			const findResult = await findSymbolByName(document, symbolName, symbolType, contextLine, characterHint);
			if ('code' in findResult) {
				const result: RenameResult = {
					success: false,
					error: findResult
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			const { position, actualSymbolType } = findResult;

			// If checkOnly, just verify rename capability
			if (checkOnly) {
				try {
					const prepareResult = await vscode.commands.executeCommand('vscode.prepareRename', uri, position);
					const result: RenameResult = {
						success: !!prepareResult,
						message: prepareResult ? `Symbol '${symbolName}' can be renamed.` : `Symbol '${symbolName}' cannot be renamed.`,
						symbolInfo: {
							name: symbolName,
							type: actualSymbolType || 'unknown',
							range: {
								startLine: position.line + 1,
								endLine: position.line + 1,
								startCharacter: position.character,
								endCharacter: position.character + symbolName.length
							}
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				} catch (error) {
					const result: RenameResult = {
						success: false,
						error: {
							code: 'SYMBOL_NOT_RENAMEABLE',
							message: `Symbol '${symbolName}' cannot be renamed: ${error instanceof Error ? error.message : 'Unknown error'}`,
							suggestions: []
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}
			}

			// Perform the rename
			const workspaceEdit = await vscode.commands.executeCommand<vscode.WorkspaceEdit>(
				'vscode.executeDocumentRenameProvider',
				uri,
				position,
				newName
			);

			if (workspaceEdit) {
				const fileName = uri.fsPath.split('/').pop() || uri.fsPath;
				const filesChanged = workspaceEdit.size;
				const locationsChanged = Array.from(workspaceEdit.entries()).reduce((sum, [, edits]) => sum + edits.length, 0);
				
				// If showPreview is true, return preview without applying changes
				if (showPreview) {
					const result: RenameResult = {
						success: true,
						message: `Preview: Would rename '${symbolName}' to '${newName}' in ${locationsChanged} location(s) across ${filesChanged} file(s)`,
						filesChanged,
						locationsChanged,
						symbolInfo: {
							name: symbolName,
							type: actualSymbolType || 'unknown',
							range: {
								startLine: position.line + 1,
								endLine: position.line + 1,
								startCharacter: position.character,
								endCharacter: position.character + symbolName.length
							}
						},
						preview: await generatePreviewFromWorkspaceEdit(workspaceEdit)
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}

				// Apply the changes
				const success = await vscode.workspace.applyEdit(workspaceEdit);
				if (success) {
					const result: RenameResult = {
						success: true,
						message: `Successfully renamed '${symbolName}' to '${newName}' in ${fileName}`,
						filesChanged,
						locationsChanged,
						symbolInfo: {
							name: symbolName,
							type: actualSymbolType || 'unknown',
							range: {
								startLine: position.line + 1,
								endLine: position.line + 1,
								startCharacter: position.character,
								endCharacter: position.character + symbolName.length
							}
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				} else {
					const result: RenameResult = {
						success: false,
						error: {
							code: 'LANGUAGE_SERVER_ERROR',
							message: 'Failed to apply rename changes to the workspace.',
							suggestions: []
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}
			} else {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'SYMBOL_NOT_RENAMEABLE',
						message: 'No rename provider available for this symbol or symbol cannot be renamed at this location.',
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred during rename operation';
			const result: RenameResult = {
				success: false,
				error: {
					code: 'LANGUAGE_SERVER_ERROR',
					message: `Rename failed: ${errorMessage}`,
					suggestions: []
				}
			};
			return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
		}
	}
}

class RegexRenameSymbolTool implements vscode.LanguageModelTool<RegexRenameParams> {
	async prepareInvocation(
		options: vscode.LanguageModelToolInvocationPrepareOptions<RegexRenameParams>,
		_token: vscode.CancellationToken
	) {
		const { lineNumber, findRegex, newName, checkOnly, filePath, contentRef } = options.input;
		const fileName = filePath ? filePath.split('/').pop() || filePath : contentRef || 'file';
		
		const confirmationMessages = {
			title: checkOnly ? 'Check Regex Rename' : 'Rename Symbol (Regex)',
			message: new vscode.MarkdownString(
				checkOnly 
					? `Check if regex \`${findRegex}\` on line ${lineNumber} in \`${fileName}\` matches a renameable symbol`
					: `Rename symbol matching \`${findRegex}\` on line ${lineNumber} in \`${fileName}\` to '${newName}'`
			),
		};

		return {
			invocationMessage: checkOnly ? `Checking regex match for rename...` : `Renaming symbol using regex...`,
			confirmationMessages,
		};
	}

	async invoke(
		options: vscode.LanguageModelToolInvocationOptions<RegexRenameParams>,
		_token: vscode.CancellationToken
	): Promise<vscode.LanguageModelToolResult> {
		const { lineNumber, lineRange, findRegex, newName, checkOnly, showPreview, filePath, contentRef } = options.input;

		try {
			const uri = resolveResourceUri(filePath, contentRef);
			if (!uri) {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'FILE_NOT_FOUND',
						message: 'No valid file path or content reference provided.',
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Validate that either lineNumber or lineRange is provided
			if (!lineNumber && !lineRange) {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'INVALID_POSITION',
						message: 'Either lineNumber or lineRange must be provided.',
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Open the document
			let document: vscode.TextDocument;
			try {
				document = await vscode.workspace.openTextDocument(uri);
			} catch (error) {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'FILE_NOT_FOUND',
						message: `Failed to open file: ${uri.fsPath}. Make sure the file exists and is accessible.`,
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Determine search lines and validate range
			let searchLines: number[];
			let searchDescription: string;

			if (lineNumber) {
				// Single line mode
				if (lineNumber < 1 || lineNumber > document.lineCount) {
					const result: RenameResult = {
						success: false,
						error: {
							code: 'INVALID_POSITION',
							message: `Line ${lineNumber} is out of range. Document has ${document.lineCount} lines.`,
							suggestions: []
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}
				searchLines = [lineNumber];
				searchDescription = `line ${lineNumber}`;
			} else if (lineRange) {
				// Range mode
				const [startLine, endLine] = lineRange;
				if (startLine < 1 || endLine > document.lineCount || startLine > endLine) {
					const result: RenameResult = {
						success: false,
						error: {
							code: 'INVALID_POSITION',
							message: `Line range [${startLine}, ${endLine}] is invalid. Document has ${document.lineCount} lines and startLine must be <= endLine.`,
							suggestions: []
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}
				searchLines = [];
				for (let i = startLine; i <= endLine; i++) {
					searchLines.push(i);
				}
				searchDescription = `lines ${startLine}-${endLine}`;
			} else {
				// This shouldn't happen due to earlier validation, but TypeScript needs it
				throw new Error('Internal error: no line specification provided');
			}

			// Search for matches in the specified lines
			const allMatches: Array<{ line: number; lineText: string; matches: RegExpMatchArray[] }> = [];

			// Create and test the regex
			let regex: RegExp;
			try {
				regex = new RegExp(findRegex, 'g');
			} catch (error) {
				// Analyze the error to provide specific guidance
				const errorMessage = error instanceof Error ? error.message : 'Unknown regex error';
				const suggestions: RenameErrorSuggestion[] = [];
				
				// Check for common escaping issues
				if (errorMessage.includes('Unterminated group') || errorMessage.includes('Invalid group')) {
					suggestions.push({
						type: 'ALTERNATIVE_MATCH',
						description: 'Escaping issue detected: Use single backslash for special characters in JSON',
						context: 'Example: "\\(" for literal parenthesis, not "\\\\("'
					});
					
					// Try to suggest a corrected version
					if (findRegex.includes('\\\\')) {
						const correctedPattern = findRegex.replace(/\\\\/g, '\\');
						suggestions.push({
							type: 'ALTERNATIVE_MATCH',
							description: `Try this corrected pattern: ${correctedPattern}`,
							context: 'Removed double-escaping'
						});
					}
				}
				
				// Check for unescaped special characters that might need escaping
				if (errorMessage.includes('Invalid escape') || errorMessage.includes('Invalid character')) {
					suggestions.push({
						type: 'ALTERNATIVE_MATCH',
						description: 'Special characters may need escaping',
						context: 'Use: \\( \\) \\[ \\] \\{ \\} \\. \\+ \\* \\? for literals'
					});
				}
				
				// Provide simple alternatives
				suggestions.push({
					type: 'ALTERNATIVE_MATCH',
					description: `Try a simple pattern: (${newName})`,
					context: 'Simple capture group around the symbol name'
				});

				const result: RenameResult = {
					success: false,
					error: {
						code: 'INVALID_REGEX',
						message: `Invalid regex pattern: ${errorMessage}. Check JSON escaping - use single backslash for special characters.`,
						suggestions
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Search through all specified lines
			for (const lineNum of searchLines) {
				const lineText = document.lineAt(lineNum - 1).text;
				regex.lastIndex = 0; // Reset regex state
				const matches = Array.from(lineText.matchAll(regex));
				if (matches.length > 0) {
					allMatches.push({ line: lineNum, lineText, matches });
				}
			}

			// Analyze all matches across all lines
			const totalMatches = allMatches.reduce((sum, lineMatch) => sum + lineMatch.matches.length, 0);
			
			if (totalMatches === 0) {
				// Try to provide helpful suggestions for common regex issues
				const suggestions: RenameErrorSuggestion[] = [];
				
				// Check if the symbol appears literally in any of the search lines
				const searchLineTexts = searchLines.map(lineNum => document.lineAt(lineNum - 1).text);
				const hasLiteralMatch = searchLineTexts.some(text => text.includes(newName));
				
				if (hasLiteralMatch) {
					suggestions.push({
						type: 'ALTERNATIVE_MATCH',
						description: `Try the simpler pattern: (${newName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
						context: `Pattern suggestion for '${newName}'`
					});
				}
				
				// Show content of searched lines
				if (searchLines.length === 1) {
					suggestions.push({
						type: 'ALTERNATIVE_MATCH',
						description: `Line ${searchLines[0]} content: "${searchLineTexts[0]}"`,
						context: 'Current line content'
					});
				} else {
					suggestions.push({
						type: 'ALTERNATIVE_MATCH',
						description: `Searched ${searchLines.length} lines (${searchLines[0]} to ${searchLines[searchLines.length - 1]}) - no matches found`,
						context: 'Search range content'
					});
				}

				const result: RenameResult = {
					success: false,
					error: {
						code: 'NO_MATCH',
						message: `Regex '${findRegex}' matched 0 times in ${searchDescription}. Expected exactly 1 match. Check the content and adjust your regex pattern.`,
						suggestions
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			if (totalMatches > 1) {
				// List all matches found for disambiguation
				const matchDetails = allMatches.flatMap(lineMatch => 
					lineMatch.matches.map(match => `Line ${lineMatch.line}: "${lineMatch.lineText.trim()}"`)
				).slice(0, 3);

				const result: RenameResult = {
					success: false,
					error: {
						code: 'MULTIPLE_MATCHES',
						message: `Regex '${findRegex}' matched ${totalMatches} times in ${searchDescription}. Expected exactly 1 match.`,
						suggestions: matchDetails.map(detail => ({
							type: 'ALTERNATIVE_MATCH' as const,
							description: detail,
							context: 'Multiple matches found'
						}))
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Get the single match
			const matchInfo = allMatches[0];
			const match = matchInfo.matches[0];
			const matchLineNumber = matchInfo.line;
			if (match.length < 2) {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'INVALID_REGEX',
						message: `Regex '${findRegex}' must contain exactly one capture group to identify the symbol to rename.`,
						suggestions: [{
							type: 'ALTERNATIVE_MATCH',
							description: `Add parentheses around the symbol: (${newName})`,
							context: 'Example: function (mySymbol)\\\\(\\\\) becomes function (mySymbol)\\\\(\\\\)'
						}]
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			if (match.length > 2) {
				const captureGroups = match.slice(1).map((group, index) => `Group ${index + 1}: "${group}"`).join(', ');
				const result: RenameResult = {
					success: false,
					error: {
						code: 'MULTIPLE_CAPTURE_GROUPS',
						message: `Regex '${findRegex}' has ${match.length - 1} capture groups, but exactly one is required. Found: ${captureGroups}`,
						suggestions: [{
							type: 'ALTERNATIVE_MATCH',
							description: `Use only one capture group around the symbol to rename`,
							context: 'Example: (handle)(Data) should be handle(Data) if renaming "Data"'
						}]
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}

			// Find the position of the captured group
			const fullMatch = match[0];
			const capturedSymbol = match[1];
			const matchIndex = match.index!;
			const captureIndex = matchIndex + fullMatch.indexOf(capturedSymbol);
			const position = new vscode.Position(matchLineNumber - 1, captureIndex);

			// If checkOnly, just verify rename capability
			if (checkOnly) {
				try {
					const prepareResult = await vscode.commands.executeCommand('vscode.prepareRename', uri, position);
					const result: RenameResult = {
						success: !!prepareResult,
						message: prepareResult ? `Symbol '${capturedSymbol}' can be renamed.` : `Symbol '${capturedSymbol}' cannot be renamed.`,
						symbolInfo: {
							name: capturedSymbol,
							type: 'regex-matched',
							range: {
								startLine: matchLineNumber,
								endLine: matchLineNumber,
								startCharacter: captureIndex,
								endCharacter: captureIndex + capturedSymbol.length
							}
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				} catch (error) {
					const result: RenameResult = {
						success: false,
						error: {
							code: 'SYMBOL_NOT_RENAMEABLE',
							message: `Symbol '${capturedSymbol}' cannot be renamed: ${error instanceof Error ? error.message : 'Unknown error'}`,
							suggestions: []
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}
			}

			// Perform the rename
			const workspaceEdit = await vscode.commands.executeCommand<vscode.WorkspaceEdit>(
				'vscode.executeDocumentRenameProvider',
				uri,
				position,
				newName
			);

			if (workspaceEdit) {
				const fileName = uri.fsPath.split('/').pop() || uri.fsPath;
				const filesChanged = workspaceEdit.size;
				const locationsChanged = Array.from(workspaceEdit.entries()).reduce((sum, [, edits]) => sum + edits.length, 0);
				
				// If showPreview is true, return preview without applying changes
				if (showPreview) {
					const result: RenameResult = {
						success: true,
						message: `Preview: Would rename '${capturedSymbol}' to '${newName}' in ${locationsChanged} location(s) across ${filesChanged} file(s)`,
						filesChanged,
						locationsChanged,
						symbolInfo: {
							name: capturedSymbol,
							type: 'regex-matched',
							range: {
								startLine: matchLineNumber,
								endLine: matchLineNumber,
								startCharacter: captureIndex,
								endCharacter: captureIndex + capturedSymbol.length
							}
						},
						preview: await generatePreviewFromWorkspaceEdit(workspaceEdit)
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}

				// Apply the changes
				const success = await vscode.workspace.applyEdit(workspaceEdit);
				if (success) {
					const result: RenameResult = {
						success: true,
						message: `Successfully renamed '${capturedSymbol}' to '${newName}' in ${fileName}`,
						filesChanged,
						locationsChanged,
						symbolInfo: {
							name: capturedSymbol,
							type: 'regex-matched',
							range: {
								startLine: matchLineNumber,
								endLine: matchLineNumber,
								startCharacter: captureIndex,
								endCharacter: captureIndex + capturedSymbol.length
							}
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				} else {
					const result: RenameResult = {
						success: false,
						error: {
							code: 'LANGUAGE_SERVER_ERROR',
							message: 'Failed to apply rename changes to the workspace.',
							suggestions: []
						}
					};
					return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
				}
			} else {
				const result: RenameResult = {
					success: false,
					error: {
						code: 'SYMBOL_NOT_RENAMEABLE',
						message: 'No rename provider available for this symbol or symbol cannot be renamed at this location.',
						suggestions: []
					}
				};
				return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
			}
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred during rename operation';
			const result: RenameResult = {
				success: false,
				error: {
					code: 'LANGUAGE_SERVER_ERROR',
					message: `Rename failed: ${errorMessage}`,
					suggestions: []
				}
			};
			return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(result, null, 2))]);
		}
	}
}

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {

	// Use the console to output diagnostic information (console.log) and errors (console.error)
	// This line of code will only be executed once when your extension is activated
	console.log('Congratulations, your extension "rename-symbol-copilot" is now active!');

	// Register the language model tools
	context.subscriptions.push(
		vscode.lm.registerTool('rename_symbol_contextual', new ContextualRenameSymbolTool()),
		vscode.lm.registerTool('rename_symbol_regex', new RegexRenameSymbolTool())
	);
}

// This method is called when your extension is deactivated
export function deactivate() {}
