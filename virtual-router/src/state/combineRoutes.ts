export const combineRoutes = (base: string, child: string): string => {
    if (!base || !child) return base ?? child ?? "";

    const baseSegments = base.split('/').filter(s => s !== "");
    const childSegments = child.split('/').filter(s => s !== "");
    if (baseSegments.length > 0 && baseSegments.at(-1) === "*") baseSegments.pop();
    if (baseSegments.length === 0)
        return `/${childSegments.join('/')}`;
    // An absolute child that already starts with its parent's path is the full route (as in
    // React Router): joining it again made '/app/app/dashboard', which never matched.
    if (child.startsWith('/') && baseSegments.every((segment, i) => childSegments[i] === segment))
        return `/${childSegments.join('/')}`;
    return `/${baseSegments.join('/')}/${childSegments.join('/')}`;
}

