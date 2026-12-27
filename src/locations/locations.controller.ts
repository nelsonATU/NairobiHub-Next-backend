import { Controller, Get, Query } from '@nestjs/common';
import { LocationsService } from './locations.service';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get('counties')
  counties() {
    return this.locations.counties();
  }

  @Get('areas')
  areas(@Query('county') countySlug = '') {
    return this.locations.areasByCounty(countySlug);
  }

  @Get('areas/search')
  searchAreas(@Query('q') query = '') {
    return this.locations.searchAreas(query);
  }
}
