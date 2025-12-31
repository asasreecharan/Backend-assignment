/**
 * 1. COMPUTE DIFF
 * Compares oldState and newState to generate a diff object.
 * Returns: { field: { old: val, new: val }, ... }
 */
function computeDiff(oldState, newState) {
    const diff = {};
    const allKeys = new Set([...Object.keys(oldState || {}), ...Object.keys(newState || {})]);

    allKeys.forEach(key => {
        const oldVal = oldState ? oldState[key] : undefined;
        const newVal = newState ? newState[key] : undefined;

        // Simple JSON stringify comparison to handle nested objects/arrays loosely
        if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
            diff[key] = {
                old: oldVal,
                new: newVal
            };
        }
    });

    return diff;
}

/**
 * 2. RECONSTRUCT STATE
 * Replays a list of audit events to build the state at a specific point in time.
 */
function reconstructState(events) {
    let state = {};

    // Sort events by time just in case, though DB usually handles this
    events.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    events.forEach(event => {
        const diff = JSON.parse(event.diff);
        
        if (event.action === 'CREATE') {
            // For CREATE, the 'new' values in diff construct the initial state
            Object.keys(diff).forEach(key => {
                state[key] = diff[key].new;
            });
        } 
        else if (event.action === 'UPDATE') {
            // For UPDATE, apply the 'new' values from the diff
            Object.keys(diff).forEach(key => {
                state[key] = diff[key].new;
            });
        } 
        else if (event.action === 'DELETE') {
            // For DELETE, usually we clear the state or mark it null
            state = null; 
        }
    });

    return state;
}

module.exports = { computeDiff, reconstructState };