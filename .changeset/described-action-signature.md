---
"@openuidev/lang-core": patch
---

`.describe()` and `.meta()` no longer drop a schema's prompt tags. Described action props and step refs print `ActionExpression`/`@Name` again, matching their JSON Schema `$ref`, and described `tagSchemaId` types keep their name.
