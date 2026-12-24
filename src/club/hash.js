export const hashText = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
