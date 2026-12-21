import { ChangeDetectionStrategy, Component, input, output, signal } from "@angular/core";
import { NgIcon, provideIcons } from "@ng-icons/core";
import { lucideArrowUp, lucideSquare } from "@ng-icons/lucide";
import { HlmButton } from "@spartan-ng/helm/button";
import { HlmTextarea } from "@spartan-ng/helm/textarea";

@Component({
  selector: "app-composer",
  imports: [HlmButton, HlmTextarea, NgIcon],
  providers: [provideIcons({ lucideArrowUp, lucideSquare })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
      <textarea
        hlmTextarea
        class="max-h-40 min-h-16 resize-none pe-12"
        placeholder="Ask anything..."
        aria-label="Message"
        [value]="text()"
        (input)="text.set($any($event.target).value)"
        (keydown.enter)="onEnter($any($event))"
      ></textarea>
      <button
        hlmBtn
        size="icon"
        class="absolute end-2 bottom-2"
        [attr.aria-label]="busy() ? 'Stop' : 'Send'"
        [disabled]="!busy() && !text().trim()"
        (click)="busy() ? stop.emit() : submit()"
      >
        <ng-icon [name]="busy() ? 'lucideSquare' : 'lucideArrowUp'" />
      </button>
    </div>
  `,
})
export class Composer {
  readonly busy = input(false);
  readonly send = output<string>();
  readonly stop = output();
  protected readonly text = signal("");

  // Enter sends; Shift+Enter (or IME composition) inserts a newline.
  protected onEnter(event: KeyboardEvent): void {
    if (event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.submit();
  }

  protected submit(): void {
    const text = this.text().trim();
    if (!text || this.busy()) return;
    this.send.emit(text);
    this.text.set("");
  }
}
