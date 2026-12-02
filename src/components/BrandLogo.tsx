import React from 'react';

interface BrandLogoProps {
  size?: number;
}

/** Renders the Pattern Studio brand icon from `public/favicon.svg`. */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 18 }) => (
  <img
    src="./favicon.svg"
    alt=""
    width={size}
    height={size}
    aria-hidden="true"
    style={{ display: 'block', flexShrink: 0, borderRadius: 4 }}
  />
);
