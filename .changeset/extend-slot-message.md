---
"@openuidev/lang-core": patch
---

`library.extend`'s error for a slot on a parent without a content slot now says what a content slot is: a prop whose type is a union of components, or an optional or array of such a union. A single component type (`z.array(A.ref)`, `A.ref.optional()`) is not one; declare the prop as a union, such as `z.array(z.union([A.ref, B.ref]))`.
