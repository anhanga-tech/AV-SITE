import React from 'react';
import { StructuredData } from './StructuredData';

interface BreadcrumbItem {
    name: string;
    item: string;
}

interface BreadcrumbSchemaProps {
    items: BreadcrumbItem[];
}

// O Google só aceita BreadcrumbList com 2 ou mais ListItem
// (https://developers.google.com/search/docs/appearance/structured-data/breadcrumb).
// Sem trilha real (ex.: a home sozinha), não emitimos o markup.
export const MIN_BREADCRUMB_ITEMS = 2;

export const BreadcrumbSchema: React.FC<BreadcrumbSchemaProps> = ({ items }) => (
  items.length < MIN_BREADCRUMB_ITEMS ? null : <StructuredData
    id="breadcrumb"
    data={{
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": items.map((item, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "name": item.name,
        "item": item.item
      }))
    }}
  />
);
