declare function check_pattern_values(instance: any, method: string, patobj: any): void;
declare function pattern_value_error(instance: any, method: string, patobj: any): any;
declare function list_patterns(instance: any, method: string, patobj: any): any[];
declare function get_pattern(router: any, patobj: any, rules?: boolean): any;
export { check_pattern_values, pattern_value_error, list_patterns, get_pattern, };
