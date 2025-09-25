// Test file for rename symbol functionality
// This file demonstrates various symbols that can be renamed using the extension

// Function declaration
function calculateTotal(price: number, tax: number): number {
    const subtotal = price * (1 + tax);
    return subtotal;
}

// Class with various symbol types
class UserManager {
    private userData: string = "default";
    
    constructor(initialData: string) {
        this.userData = initialData;
    }
    
    public processUser(): string {
        return this.userData.toUpperCase();
    }
    
    private validateInput(input: string): boolean {
        return input.length > 0;
    }
}

// Interface
interface ApiResponse {
    success: boolean;
    data: any;
    message?: string;
}

// Type alias
type ProcessingStatus = 'pending' | 'completed' | 'failed';

// Enum
enum LogLevel {
    ERROR = 'error',
    WARN = 'warn', 
    INFO = 'info',
    DEBUG = 'debug'
}

// Variables and usage
// Test file for rename symbol functionality

function myTestFunction() {
    const inputString = "test data";
    console.log(inputString);
    return inputString.toUpperCase();
}

class SampleClass {
    private value: string;
    
    constructor(initialValue: string) {
        this.value = initialValue;
    }
    
    public myMethod(): string {
        return this.value;
    }
    
    public updateValue(newValue: string): void {
        this.value = newValue;
    }
}

interface DataProcessor {
    process(data: string): string;
}

enum ProcessingMode {
    SYNC,
    ASYNC,
    BATCH
}

const instance = new SampleClass("example");
console.log(instance.myMethod());

// Example usage
const result = myTestFunction();

// Additional symbols for fuzzy matching testing
const TestClss = SampleClass; // typo: should be TestClass
const myMthod = instance.myMethod; // typo: should be myMethod

// Regex testing examples (computeSum function for regex pattern testing)
function computeSum(a: number, b: number): number {
    return a + b;
}
const status: ProcessingStatus = 'completed';

// Function with parameters
function handleApiCall(endpoint: string, payload: any): Promise<ApiResponse> {
    return new Promise((resolve) => {
        resolve({
            success: true,
            data: payload
        });
    });
}

// Example usage for AI assistants:
// 1. Simple contextual rename: "UserManager" -> "CustomerManager"
// 2. Method rename with disambiguation: "processUser" method -> "processCustomer"  
// 3. Variable rename: "userData" -> "customerData"
// 4. Type rename: "ProcessingStatus" -> "TaskStatus"
// 5. Enum value rename: "LogLevel.INFO" -> "LogLevel.INFORMATION"