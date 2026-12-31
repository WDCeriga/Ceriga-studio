import React from 'react';
/** Stands in for the shared back button in tests that render a page without its router. */
export const backButtonMock = { BackButton: ({ to, state, replace, children, iconOnly, size, ...rest }) => React.createElement(to ? 'a' : 'button', { href: to, 'aria-label': iconOnly ? children : undefined, ...rest }, iconOnly ? null : children) };
