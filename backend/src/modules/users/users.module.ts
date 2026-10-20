import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PreferencesModule } from '../preferences/preferences.module';
import { ExportService } from './export/export.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule, PreferencesModule],
  controllers: [UsersController],
  providers: [UsersService, ExportService],
  exports: [UsersService],
})
export class UsersModule {}
