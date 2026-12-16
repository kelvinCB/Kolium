if (import.meta.env.KOLIUM_AMPLIFY_PREVIEW) {
    void import('./amplify-preview/entry');
} else {
    void import('./main-kolium');
}
