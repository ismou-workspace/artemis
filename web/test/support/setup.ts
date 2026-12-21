import { configure } from '@testing-library/react';

// The first test of a file waits for its lazy route and its modules: more than Testing Library's
// default second on a small runner.
configure({ asyncUtilTimeout: 10_000 });
