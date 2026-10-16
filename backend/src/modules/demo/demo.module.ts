import { Module } from '@nestjs/common';
import { DemoContentService } from './demo-content.service';

@Module({ providers: [DemoContentService], exports: [DemoContentService] })
export class DemoModule {}
