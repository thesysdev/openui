import { createLibrary } from "@openuidev/angular-lang";
import { Button } from "./components/button";
import { Callout } from "./components/callout";
import { Card } from "./components/card";
import { Chart } from "./components/chart";
import { Form } from "./components/form";
import { Input } from "./components/input";
import { Row } from "./components/row";
import { Select } from "./components/select";
import { Stack } from "./components/stack";
import { Stat } from "./components/stat";
import { Table } from "./components/table";
import { Textarea } from "./components/textarea";
import { TextContent } from "./components/text-content";

// The components the model may use, in prompt order.
export const library = createLibrary({
  root: "Stack",
  components: [
    Stack,
    Row,
    Card,
    TextContent,
    Callout,
    Stat,
    Table,
    Chart,
    Form,
    Input,
    Select,
    Textarea,
    Button,
  ],
});
