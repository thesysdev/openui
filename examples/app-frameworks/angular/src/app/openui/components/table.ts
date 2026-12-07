import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { defineComponent } from "@openuidev/angular-lang";
import { HlmTableImports } from "@spartan-ng/helm/table";
import type { z } from "zod/v4";
import { definitions, type TableSchema } from "../definitions";

@Component({
  selector: "openui-table",
  imports: [HlmTableImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div hlmTableContainer>
      <table hlmTable>
        @if (props().caption) {
          <caption hlmTableCaption>
            {{
              props().caption
            }}
          </caption>
        }
        <thead hlmTableHeader>
          <tr hlmTableRow>
            @for (column of props().columns ?? []; track $index) {
              <th hlmTableHead>{{ column }}</th>
            }
          </tr>
        </thead>
        <tbody hlmTableBody>
          @for (row of props().rows ?? []; track $index) {
            <tr hlmTableRow>
              @for (cell of row ?? []; track $index) {
                <td hlmTableCell>{{ cell }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class TableView {
  readonly props = input.required<z.infer<typeof TableSchema>>();
}

export const Table = defineComponent({ ...definitions.Table, component: TableView });
